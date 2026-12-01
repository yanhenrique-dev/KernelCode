//! Schema creation and versioned migrations for the session store.

use rusqlite::{params, Connection};

use super::{ensure_orchestration_history, now_millis};

const MIGRATION_V1: &str = r#"
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  cwd TEXT NOT NULL,
  harness TEXT NOT NULL,
  model TEXT NOT NULL,
  model_settings TEXT NOT NULL DEFAULT '{}',
  runtime_mode TEXT NOT NULL,
  title TEXT NOT NULL,
  provider_session_id TEXT,
  blocks_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS sessions_cwd_updated_idx
  ON sessions (cwd, updated_at DESC);
"#;

/// Add a `sessions` column when it is absent, so a half-applied history cannot
/// leave the schema short of what the queries select.
fn ensure_session_column(conn: &Connection, column: &str, decl: &str) -> rusqlite::Result<()> {
    let present: i64 = conn.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('sessions') WHERE name = ?1",
        params![column],
        |row| row.get(0),
    )?;
    if present == 0 {
        conn.execute(
            &format!("ALTER TABLE sessions ADD COLUMN {column} {decl}"),
            [],
        )?;
    }
    Ok(())
}

/// Add a `sessions` column when it is missing, tolerating the case where a
/// recorded migration version has no matching column.
fn ensure_column(conn: &Connection, name: &str, decl: &str) -> rusqlite::Result<()> {
    ensure_session_column(conn, name, decl)
}

/// In-flight refs belong to the window that saved them. `owner` is last so a
/// writer that still names only `(session_id, cwd, sort_index)` keeps working
/// and lands in the main window instead of failing the insert.
const CREATE_IN_FLIGHT_SESSIONS: &str = r#"
CREATE TABLE IF NOT EXISTS in_flight_sessions (
  session_id TEXT NOT NULL,
  cwd TEXT NOT NULL,
  sort_index INTEGER NOT NULL,
  owner TEXT NOT NULL DEFAULT 'main',
  PRIMARY KEY (owner, session_id)
);
"#;

fn in_flight_table_has_owner(conn: &Connection) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(
           SELECT 1 FROM pragma_table_info('in_flight_sessions') WHERE name = 'owner'
         )",
        [],
        |row| row.get(0),
    )
}

/// Rebuild the v4 `in_flight_sessions` table when it predates per-window
/// ownership. Existing rows become the main window's snapshot; the primary key
/// widens to `(owner, session_id)` so every window can list the same session.
fn ensure_in_flight_owners(conn: &Connection) -> rusqlite::Result<()> {
    let exists: bool = conn.query_row(
        "SELECT EXISTS(
           SELECT 1 FROM sqlite_master
           WHERE type = 'table' AND name = 'in_flight_sessions'
         )",
        [],
        |row| row.get(0),
    )?;
    if !exists {
        return conn.execute_batch(CREATE_IN_FLIGHT_SESSIONS);
    }
    if in_flight_table_has_owner(conn)? {
        return Ok(());
    }
    conn.execute_batch(
        "DROP TABLE IF EXISTS in_flight_sessions_v1;
         ALTER TABLE in_flight_sessions RENAME TO in_flight_sessions_v1;
         CREATE TABLE in_flight_sessions (
           session_id TEXT NOT NULL,
           cwd TEXT NOT NULL,
           sort_index INTEGER NOT NULL,
           owner TEXT NOT NULL DEFAULT 'main',
           PRIMARY KEY (owner, session_id)
         );
         INSERT INTO in_flight_sessions (session_id, cwd, sort_index, owner)
           SELECT session_id, cwd, sort_index, 'main' FROM in_flight_sessions_v1;
         DROP TABLE in_flight_sessions_v1;",
    )
}

pub(super) fn migrate(conn: &Connection) -> rusqlite::Result<()> {
    // One transaction for the whole versioned schema, including the repair
    // passes below. A crash between an ALTER and its version row used to leave
    // a database that could never start again; with BEGIN IMMEDIATE the
    // filesystem either has the old schema or the fully migrated one.
    conn.execute_batch("BEGIN IMMEDIATE")?;
    let result = migrate_inner(conn).and_then(|()| conn.execute_batch("COMMIT"));
    if result.is_err() {
        let _ = conn.execute_batch("ROLLBACK");
    }
    result
}

fn migrate_inner(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
           version INTEGER PRIMARY KEY,
           applied_at INTEGER NOT NULL
         )",
        [],
    )?;
    let current: i64 = conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |row| row.get(0),
    )?;
    let backfill_search = current < 21;
    // A recorded version can outlive the table itself (another build may have
    // written the version row, or the CREATE may have been rolled back while
    // the version commit survived). `CREATE TABLE IF NOT EXISTS` is idempotent,
    // so restore it before any ALTER or repair query touches `sessions`.
    let sessions_table: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sessions')",
        [],
        |row| row.get(0),
    )?;
    if !sessions_table {
        conn.execute_batch(MIGRATION_V1)?;
    }
    if current < 1 {
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 2 {
        ensure_column(conn, "branch", "TEXT")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (2, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 3 {
        ensure_column(conn, "context_used", "INTEGER")?;
        ensure_column(conn, "context_window", "INTEGER")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (3, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 4 {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS in_flight_sessions (
               session_id TEXT PRIMARY KEY,
               cwd TEXT NOT NULL,
               sort_index INTEGER NOT NULL
             );",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (4, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 5 {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS workspace_snapshot (
               id INTEGER PRIMARY KEY CHECK (id = 1),
               snapshot_json TEXT NOT NULL,
               updated_at INTEGER NOT NULL
             );",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (5, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 6 {
        ensure_column(conn, "archived", "INTEGER NOT NULL DEFAULT 0")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (6, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 7 {
        ensure_column(conn, "worktree_cwd", "TEXT")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (7, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 8 {
        // `list_by_project` used to filter with
        // `blocks_json LIKE '%"role":"user"%'`, which reads and substring-scans
        // every transcript in the project on each switch. Materialize the
        // predicate so the covering index can answer it instead.
        ensure_column(conn, "has_user_message", "INTEGER NOT NULL DEFAULT 0")?;
        conn.execute(
            "UPDATE sessions SET has_user_message =
               CASE WHEN blocks_json != '[]' AND blocks_json LIKE '%\"role\":\"user\"%'
                    THEN 1 ELSE 0 END",
            [],
        )?;
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_updated_idx;
             CREATE INDEX IF NOT EXISTS sessions_cwd_listed_idx
               ON sessions (cwd, has_user_message, updated_at DESC);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (8, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 21 {
        ensure_column(conn, "search_text", "TEXT NOT NULL DEFAULT ''")?;
        // The context popover splits cache writes and reasoning out of the
        // legacy cached/generated counters; persist them for reopened sessions.
        ensure_session_column(conn, "context_cache_write", "INTEGER")?;
        ensure_session_column(conn, "context_reasoning", "INTEGER")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (21, ?1)",
            params![now_millis()],
        )?;
    }
    // A recorded version row can outlive the schema it describes when another
    // build reuses the same numbers, leaving columns that every listing query
    // (and the covering index below) depends on missing. Repair before use.
    for (column, decl) in [
        ("branch", "TEXT"),
        ("context_used", "INTEGER"),
        ("context_window", "INTEGER"),
        ("context_prompt", "INTEGER"),
        ("context_cached", "INTEGER"),
        ("context_generated", "INTEGER"),
        ("context_cache_write", "INTEGER"),
        ("context_reasoning", "INTEGER"),
        ("archived", "INTEGER NOT NULL DEFAULT 0"),
        ("worktree_cwd", "TEXT"),
        ("has_user_message", "INTEGER NOT NULL DEFAULT 0"),
        ("pinned", "INTEGER NOT NULL DEFAULT 0"),
        ("linked_work_item_json", "TEXT"),
        ("provider_account_id", "TEXT"),
        ("worktree_removed", "INTEGER NOT NULL DEFAULT 0"),
        ("is_draft", "INTEGER NOT NULL DEFAULT 0"),
        ("automation_id", "TEXT"),
        ("queued_messages_json", "TEXT NOT NULL DEFAULT '[]'"),
        ("queue_status", "TEXT"),
        ("sidebar_hidden", "INTEGER NOT NULL DEFAULT 0"),
        ("search_text", "TEXT NOT NULL DEFAULT ''"),
    ] {
        ensure_session_column(conn, column, decl)?;
    }
    if current < 9 {
        // v8 stopped the blob scan but still cost a table seek per row, and
        // every summary column (`created_at`, `updated_at`, `branch`,
        // `archived`) is stored *after* `blocks_json` in the record — so
        // reaching them meant walking past a ~180 KB transcript's overflow
        // pages, 120 times over, on each project switch. Widening the index to
        // cover the whole projection keeps the query inside the index and off
        // the table entirely: measured 7.3 ms -> 0.24 ms for 120 sessions.
        // Version rows are not proof the columns landed: a DB can carry a
        // recorded version from another build without the ALTER that went with
        // it, and indexing a missing column aborts the whole migration.
        ensure_column(conn, "branch", "TEXT")?;
        ensure_column(conn, "archived", "INTEGER NOT NULL DEFAULT 0")?;
        ensure_column(conn, "has_user_message", "INTEGER NOT NULL DEFAULT 0")?;
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_listed_idx;
             CREATE INDEX IF NOT EXISTS sessions_cwd_cover_idx
               ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                            model, runtime_mode, title, provider_session_id,
                            created_at, branch, archived);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (9, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 10 {
        crate::notes::ensure_notes_table(conn)?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (10, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 11 {
        // Pinning is a listing column, so it has to live in the covering
        // index with `archived`. Selecting it off the table would walk past
        // `blocks_json` on every project switch.
        ensure_column(conn, "pinned", "INTEGER NOT NULL DEFAULT 0")?;
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_cover_idx;
             CREATE INDEX IF NOT EXISTS sessions_cwd_cover_idx
               ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                            model, runtime_mode, title, provider_session_id,
                            created_at, branch, archived, pinned);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (11, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 12 {
        // The sidebar renders this metadata for every row, so keep it in the
        // same covering index as the rest of the session-card projection.
        ensure_column(conn, "linked_work_item_json", "TEXT")?;
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_cover_idx;
             CREATE INDEX IF NOT EXISTS sessions_cwd_cover_idx
               ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                            model, runtime_mode, title, provider_session_id,
                            created_at, branch, archived, pinned,
                            linked_work_item_json);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (12, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 13 {
        crate::notes::ensure_notes_table(conn)?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (13, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 14 {
        ensure_session_column(conn, "provider_account_id", "TEXT")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (14, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 15 {
        ensure_session_column(conn, "worktree_removed", "INTEGER NOT NULL DEFAULT 0")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (15, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 16 {
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_cover_idx;
             CREATE INDEX sessions_cwd_cover_idx
               ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                            model, runtime_mode, title, provider_session_id,
                            created_at, branch, archived, pinned,
                            linked_work_item_json, worktree_cwd, worktree_removed);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (16, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 17 {
        // Draft is rendered on every session card. Materialize it alongside
        // `has_user_message` so listing never has to read transcript blobs.
        ensure_session_column(conn, "is_draft", "INTEGER NOT NULL DEFAULT 0")?;
        conn.execute(
            "UPDATE sessions SET is_draft =
               CASE WHEN blocks_json LIKE '%\"role\":\"user\"%'
                          AND blocks_json LIKE '%\"draft\":true%'
                    THEN 1 ELSE 0 END",
            [],
        )?;
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_cover_idx;
             CREATE INDEX sessions_cwd_cover_idx
               ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                            model, runtime_mode, title, provider_session_id,
                            created_at, branch, archived, pinned,
                            linked_work_item_json, worktree_cwd, worktree_removed,
                            is_draft);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (17, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 18 {
        // Sidebar cards show whether a session came from an automation.
        ensure_session_column(conn, "automation_id", "TEXT")?;
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_cover_idx;
             CREATE INDEX sessions_cwd_cover_idx
               ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                            model, runtime_mode, title, provider_session_id,
                            created_at, branch, archived, pinned,
                            linked_work_item_json, worktree_cwd, worktree_removed,
                            is_draft, automation_id);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (18, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 19 {
        // Keep sidebar visibility in the projection without reading transcripts.
        conn.execute_batch(
            "DROP INDEX IF EXISTS sessions_cwd_cover_idx;
             CREATE INDEX sessions_cwd_cover_idx
               ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                            model, runtime_mode, title, provider_session_id,
                            created_at, branch, archived, pinned,
                            linked_work_item_json, worktree_cwd, worktree_removed,
                            is_draft, automation_id, sidebar_hidden);",
        )?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (19, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 20 {
        // The context popover splits the last request into prompt, cached
        // prompt and generated tokens. Without these, a reopened session can
        // only show the total until the next turn re-reports.
        ensure_session_column(conn, "context_prompt", "INTEGER")?;
        ensure_session_column(conn, "context_cached", "INTEGER")?;
        ensure_session_column(conn, "context_generated", "INTEGER")?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (20, ?1)",
            params![now_millis()],
        )?;
    }
    if current < 22 {
        // The quit snapshot used to be global: every window's replace deleted
        // the others' refs, so a quit/crash restored only the last writer's
        // sessions. Give each row an owner and keep old rows as the main
        // window's snapshot.
        ensure_in_flight_owners(conn)?;
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (22, ?1)",
            params![now_millis()],
        )?;
    }
    // Create even when a version row already exists (another build may have
    // used the same numbers, or a previous run recorded the version without
    // the table). Restore writes into these; missing tables look like a
    // blank homepage. `in_flight_sessions` also repairs a v22 row that
    // survived without the rebuild.
    ensure_in_flight_owners(conn)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS workspace_snapshot (
           id INTEGER PRIMARY KEY CHECK (id = 1),
           snapshot_json TEXT NOT NULL,
           updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS workspace_window_snapshots (
           label TEXT PRIMARY KEY,
           snapshot_json TEXT NOT NULL,
           updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS worktree_removals (
           path TEXT PRIMARY KEY,
           sessions_json TEXT NOT NULL
         );",
    )?;
    // Compatibility only: earlier Inbox Ask builds saved temporary chats here.
    // Keep those records off normal surfaces without deleting their transcripts.
    ensure_session_column(conn, "inbox_ask", "TEXT")?;
    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS sessions_legacy_inbox
         ON sessions (id) WHERE inbox_ask IS NOT NULL;",
    )?;
    // Unscoped session search pins this index with `INDEXED BY`, and SQLite
    // rejects that statement outright when the index is missing instead of
    // falling back to another plan. The versioned blocks above are the normal
    // path, but a recorded version can outlive the schema it describes, so
    // restore the index here for the same reason the tables above are
    // restored: a missing index would fail every search without a `cwd`.
    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS sessions_cwd_cover_idx
           ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                        model, runtime_mode, title, provider_session_id,
                        created_at, branch, archived, pinned,
                        linked_work_item_json, worktree_cwd, worktree_removed,
                        is_draft, automation_id, sidebar_hidden);",
    )?;
    crate::notes::ensure_notes_table(conn)?;
    crate::reminders::ensure_table(conn)?;
    crate::automations::ensure_tables(conn)?;
    ensure_orchestration_history(conn)?;
    crate::mono_transcript::ensure_tables(conn)?;
    if backfill_search || search_text_needs_backfill(conn)? {
        backfill_search_text(conn)?;
    }
    Ok(())
}

/// Populate the Rust-lowercased search column for rows written before v21.
/// SQLite's LOWER is ASCII-only, so accented text would otherwise stay
/// unmatched forever.
fn search_text_needs_backfill(conn: &Connection) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(
           SELECT 1 FROM sessions
           WHERE search_text = '' AND (title != '' OR blocks_json != '[]')
           LIMIT 1
         )",
        [],
        |row| row.get(0),
    )
}

fn backfill_search_text(conn: &Connection) -> rusqlite::Result<()> {
    let mut after = String::new();
    loop {
        let mut rows: Vec<(String, String, String)> = Vec::new();
        {
            let mut statement = conn.prepare(
                "SELECT id, title, blocks_json FROM sessions
                 WHERE id > ?1 ORDER BY id LIMIT 32",
            )?;
            let mapped =
                statement.query_map([&after], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
            for row in mapped {
                rows.push(row?);
            }
        }
        if rows.is_empty() {
            break;
        }
        for (id, title, raw) in rows {
            after = id.clone();
            let blocks: serde_json::Value = match serde_json::from_str(&raw) {
                Ok(blocks) => blocks,
                Err(error) => {
                    // A single corrupt transcript must not abort startup, but
                    // silently indexing it as empty used to make its messages
                    // unfindable with no trace. Log the id so it can be fixed.
                    eprintln!(
                        "KernelCode: search backfill skipped malformed transcript for session {id}: {error}"
                    );
                    continue;
                }
            };
            let text = crate::mono_transcript::session_search_text(&title, &blocks);
            conn.execute(
                "UPDATE sessions SET search_text = ?2 WHERE id = ?1",
                params![id, text],
            )?;
        }
    }
    Ok(())
}
