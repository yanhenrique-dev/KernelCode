use super::*;
use crate::fs::GitInfo;
use rusqlite::hooks::{AuthAction, Authorization};
use serde_json::json;
use std::sync::atomic::AtomicUsize;
use std::thread;
use std::time::{Duration, Instant};

#[test]
fn search_keeps_older_mono_messages_available_after_conversion() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mut mono = sample("mono", "/tmp/a", "Mono");
    mono.blocks = json!([{ "id":"old", "role":"user", "text":"Archived needle" }, { "id":"answer", "role":"assistant", "text":"Done" }]);
    upsert_session(&conn, &mono).unwrap();
    crate::mono_transcript::migrate_transcript(&conn, "mono").unwrap();
    let result = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "Archived needle".into(),
            cwd: None,
            include_archived: false,
            search_owner: "mono-search".into(),
        },
    )
    .unwrap();
    assert_eq!(result.hits.len(), 1);
    assert_eq!(result.hits[0].block_id.as_deref(), Some("old"));
}

#[test]
fn startup_does_not_read_saved_transcripts() {
    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-startup-transcripts-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let path = data_dir.join("kernelcode.db");
    {
        let store = SessionStore::open(path.clone()).unwrap();
        let conn = store.lock_conn().unwrap();
        conn.execute(
            "INSERT INTO sessions (
               id, cwd, harness, model, runtime_mode, title,
               blocks_json, created_at, updated_at
             ) VALUES ('large', '/tmp', 'opencode', 'test', 'full-access', 'Large', ?1, 1, 1)",
            ["x".repeat(8_000_000)],
        )
        .unwrap();
    }

    let transcript_reads = Arc::new(AtomicUsize::new(0));
    let reads = Arc::clone(&transcript_reads);
    let mut managed = None;
    init_with(
        || Ok(data_dir.clone()),
        |requested_path| {
            assert_eq!(requested_path, path);
            let store = SessionStore::open(requested_path)?;
            store
                .lock_conn()?
                .authorizer(Some(move |context: rusqlite::hooks::AuthContext<'_>| {
                    if matches!(
                        context.action,
                        AuthAction::Read {
                            table_name: "sessions",
                            column_name: "blocks_json"
                        }
                    ) {
                        reads.fetch_add(1, Ordering::Relaxed);
                        Authorization::Deny
                    } else {
                        Authorization::Allow
                    }
                }))
                .map_err(|error| error.to_string())?;
            Ok(store)
        },
        |store| managed = Some(store),
    )
    .unwrap();
    assert_eq!(transcript_reads.load(Ordering::Relaxed), 0);
    drop(managed);
    let _ = std::fs::remove_dir_all(data_dir);
}

#[test]
fn quarantines_a_corrupt_database_and_starts_on_a_fresh_one() {
    let dir = std::env::temp_dir().join(format!(
        "kernelcode-corrupt-db-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("kernelcode.db");
    std::fs::write(&path, b"this is not a sqlite database").unwrap();

    let store =
        SessionStore::open(path.clone()).expect("a corrupt database must not abort startup");
    {
        let conn = store.lock_conn().unwrap();
        let sessions: i64 = conn
            .query_row("SELECT COUNT(*) FROM sessions", [], |row| row.get(0))
            .unwrap();
        assert_eq!(sessions, 0);
    }

    let quarantined: Vec<_> = std::fs::read_dir(&dir)
        .unwrap()
        .flatten()
        .filter(|entry| entry.file_name().to_string_lossy().contains(".corrupt-"))
        .collect();
    assert_eq!(quarantined.len(), 1, "the corrupt file must be preserved");
    assert_eq!(
        std::fs::read(quarantined[0].path()).unwrap(),
        b"this is not a sqlite database"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn open_restricts_the_database_and_its_directory() {
    use std::os::unix::fs::PermissionsExt;

    let data_dir =
        std::env::temp_dir().join(format!("kernelcode-store-mode-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&data_dir).unwrap();
    std::fs::set_permissions(&data_dir, std::fs::Permissions::from_mode(0o755)).unwrap();
    let path = data_dir.join("kernelcode.db");
    let store = SessionStore::open(path.clone()).unwrap();
    assert_eq!(
        std::fs::metadata(&data_dir).unwrap().permissions().mode() & 0o777,
        0o700
    );
    assert_eq!(
        std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
        0o600
    );
    drop(store);
    let _ = std::fs::remove_dir_all(data_dir);
}

fn sample(id: &str, cwd: &str, title: &str) -> SessionUpsert {
    SessionUpsert {
        sidebar_hidden: false,
        id: id.into(),
        cwd: cwd.into(),
        harness: "cursor".into(),
        model: "gpt-5".into(),
        model_settings: json!({ "thinking": "high" }),
        runtime_mode: "full-access".into(),
        title: title.into(),
        provider_session_id: Some("acp-session-1".into()),
        provider_account_id: None,
        blocks: json!([{ "id": "b1", "role": "user", "text": "hello" }]),
        queued_messages: vec![],
        queue_status: None,
        context_used: None,
        context_window: None,
        context_prompt: None,
        context_cached: None,
        context_generated: None,
        context_cache_write: None,
        context_reasoning: None,
        branch: None,
        worktree_cwd: None,
        worktree_removed: false,
        linked_work_item: None,
        automation_id: None,
        expected_updated_at: None,
    }
}

#[test]
fn legacy_inbox_chats_are_not_normal_sessions() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    upsert_session(&conn, &sample("project", "/tmp/project", "Login")).unwrap();
    upsert_session(&conn, &sample("ask", "/tmp/project", "Login")).unwrap();
    conn.execute("UPDATE sessions SET inbox_ask = '{}' WHERE id = 'ask'", [])
        .unwrap();
    migrate(&conn).unwrap();
    let rows = list_by_project(&conn, "/tmp/project").unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].id, "project");
    assert!(get_session(&conn, "ask").unwrap().is_none());
    let search = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "Login".into(),
            cwd: None,
            include_archived: true,
            search_owner: String::new(),
        },
    )
    .unwrap();
    assert!(search.hits.iter().all(|hit| hit.session_id == "project"));
    // Hiding the old implementation's records does not delete their data.
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM sessions", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 2);
}

#[test]
fn orchestration_history_groups_workers_and_keeps_their_transcripts() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    for id in ["lead", "worker-a", "worker-b", "unrelated"] {
        upsert_session(&conn, &sample(id, "/tmp/a", id)).unwrap();
    }
    let run = json!({"status": "active", "tasks": [
        {"sessionId": "worker-a", "title": "UI", "harness": "opencode", "model": "one", "status": "running", "prompt": "private instructions", "result": "large result"},
        {"sessionId": "worker-b", "title": "Tests", "harness": "opencode", "model": "two", "status": "queued"}
    ]});
    save_orchestration(&conn, "lead", &run).unwrap();
    // Reopening/migration must not hydrate, pause or otherwise mutate runs.
    migrate(&conn).unwrap();
    let rows = list_by_project(&conn, "/tmp/a").unwrap();
    assert_eq!(rows.len(), 2);
    let lead = rows.iter().find(|row| row.id == "lead").unwrap();
    let summary = lead.orchestration.as_ref().unwrap();
    assert_eq!(summary["tasks"].as_array().unwrap().len(), 2);
    assert_eq!(summary["status"], "active");
    assert!(summary["tasks"][0].get("prompt").is_none());
    assert!(summary["tasks"][0].get("result").is_none());
    let worker = get_session(&conn, "worker-a").unwrap().unwrap();
    assert_eq!(worker.orchestration_lead_id.as_deref(), Some("lead"));
    assert!(has_user_block(&worker.blocks));
    // A later run replaces the card's agents without resurfacing old chats.
    save_orchestration(&conn, "lead", &json!({"status": "active", "tasks": []})).unwrap();
    assert_eq!(list_by_project(&conn, "/tmp/a").unwrap().len(), 2);
}

#[test]
fn worker_upserts_carry_ownership_before_the_run_is_saved() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut worker = sample("worker", "/tmp/a", "Worker");
    worker.blocks =
        json!([{"id": "u", "role": "user", "text": "Task", "orchestrationLeadId": "lead"}]);
    worker.linked_work_item = Some(json!({"kind": "pr", "number": 1}));
    let summary = upsert_session(&conn, &worker).unwrap();
    assert_eq!(summary.orchestration_lead_id.as_deref(), Some("lead"));
    assert!(list_by_project(&conn, "/tmp/a").unwrap().is_empty());
    assert!(list_linked(&conn).unwrap().is_empty());
    // An older renderer's next write cannot accidentally detach a worker.
    worker.blocks = json!([{"id": "u", "role": "user", "text": "Task"}]);
    upsert_session(&conn, &worker).unwrap();
    assert!(list_by_project(&conn, "/tmp/a").unwrap().is_empty());
}

#[test]
fn migration_groups_workers_from_the_earlier_preview() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    for id in ["lead", "old-worker", "current-worker"] {
        upsert_session(&conn, &sample(id, "/tmp/a", id)).unwrap();
    }
    conn.execute(
        "UPDATE sessions SET blocks_json = ?1 WHERE id = 'old-worker'",
        [
            json!([{"role": "user", "orchestrationLeadId": "lead", "text": "Old task"}])
                .to_string(),
        ],
    )
    .unwrap();
    conn.execute("INSERT INTO orchestration_runs(lead_id, state) VALUES ('lead', ?1)", [json!({"status": "paused", "tasks": [{"sessionId": "current-worker", "title": "Task", "harness": "opencode", "model": "one", "status": "completed"}]}).to_string()]).unwrap();
    conn.execute_batch("DROP TABLE orchestration_sidebar; DROP TABLE orchestration_workers;")
        .unwrap();
    migrate(&conn).unwrap();
    let rows = list_by_project(&conn, "/tmp/a").unwrap();
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].id, "lead");
    assert_eq!(
        rows[0].orchestration.as_ref().unwrap()["tasks"][0]["title"],
        "Task"
    );
    assert_eq!(
        worker_parent(&conn, "old-worker").unwrap().as_deref(),
        Some("lead")
    );
    assert_eq!(
        worker_parent(&conn, "current-worker").unwrap().as_deref(),
        Some("lead")
    );
}

/// The sidebar query must stay answerable from the index alone. Selecting a
/// column the index does not carry silently reintroduces a table seek per
/// row, and every summary column sits behind a ~180 KB `blocks_json` blob
/// in the record, so that regression is worth ~30x on a real project.
#[test]
fn list_by_project_is_served_by_a_covering_index() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "A1")).unwrap();
    for upgraded in [false, true] {
        if upgraded {
            // Exercise an existing v15 database with the old projection.
            conn.execute_batch(
                "DROP INDEX sessions_cwd_cover_idx;
                 CREATE INDEX sessions_cwd_cover_idx
                   ON sessions (cwd, has_user_message, updated_at DESC, id, harness,
                                model, runtime_mode, title, provider_session_id,
                                created_at, branch, archived, pinned, linked_work_item_json);
                 DELETE FROM schema_migrations WHERE version >= 16;",
            )
            .unwrap();
            migrate(&conn).unwrap();
        }
        let plan: String = conn
            .query_row(
                "EXPLAIN QUERY PLAN
             SELECT id, cwd, harness, model, runtime_mode, title, provider_session_id,
                    created_at, updated_at, branch, archived, pinned,
                    linked_work_item_json, worktree_cwd, worktree_removed, is_draft,
                    automation_id, sidebar_hidden,
                    (SELECT summary FROM orchestration_sidebar WHERE lead_id = sessions.id)
             FROM sessions
             WHERE cwd = ?1
               AND has_user_message = 1
               AND id NOT IN (SELECT id FROM sessions WHERE inbox_ask IS NOT NULL)
               AND id NOT IN (SELECT session_id FROM orchestration_workers)
             ORDER BY updated_at DESC, id ASC",
                params!["/tmp/a"],
                |row| row.get(3),
            )
            .unwrap();
        assert!(
            plan.contains("COVERING INDEX"),
            "sidebar listing fell back to table seeks: {plan}"
        );
    }
}

#[test]
fn upsert_tracks_whether_a_user_has_spoken() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut quiet = sample("s1", "/tmp/a", "Quiet");
    quiet.blocks = json!([{ "id": "b1", "role": "assistant", "text": "hi" }]);
    upsert_session(&conn, &quiet).unwrap();
    assert!(list_by_project(&conn, "/tmp/a").unwrap().is_empty());

    // The flag has to follow the transcript, not just the first write.
    quiet.blocks = json!([
        { "id": "b1", "role": "assistant", "text": "hi" },
        { "id": "b2", "role": "user", "text": "hello" }
    ]);
    upsert_session(&conn, &quiet).unwrap();
    assert_eq!(list_by_project(&conn, "/tmp/a").unwrap().len(), 1);
}

#[test]
fn draft_marker_round_trips_through_session_summaries() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "Draft");
    session.blocks = json!([
        { "id": "b1", "role": "user", "text": "start" },
        { "id": "b2", "role": "assistant", "text": "done" },
        { "id": "b3", "role": "user", "text": "hello", "draft": true }
    ]);

    let saved = upsert_session(&conn, &session).unwrap();
    assert!(saved.draft);
    assert!(list_by_project(&conn, "/tmp/a").unwrap()[0].draft);

    session.blocks = json!([
        { "id": "b1", "role": "user", "text": "start" },
        { "id": "b2", "role": "assistant", "text": "done" },
        { "id": "b3", "role": "user", "text": "hello" }
    ]);
    let sent = upsert_session(&conn, &session).unwrap();
    assert!(!sent.draft);
    assert!(!list_by_project(&conn, "/tmp/a").unwrap()[0].draft);
}

#[test]
fn migrate_creates_sessions_table() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 2",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
    let table: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'sessions'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(table, 1);
    let branch: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('sessions') WHERE name = 'branch'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(branch, 1);
}

#[test]
fn upsert_preserves_created_at_and_updates_fields() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    thread::sleep(Duration::from_millis(5));
    let mut next = sample("s1", "/tmp/a", "Updated");
    next.provider_session_id = Some("acp-session-2".into());
    next.blocks = json!([
        { "id": "b1", "role": "user", "text": "hello" },
        { "id": "b2", "role": "assistant", "text": "world" }
    ]);
    let second = upsert_session(&conn, &next).unwrap();
    assert_eq!(second.created_at, first.created_at);
    assert!(second.updated_at > first.updated_at);
    assert_eq!(second.title, "Updated");
    assert_eq!(second.provider_session_id.as_deref(), Some("acp-session-2"));
}

#[test]
fn stale_window_cannot_replace_a_newer_transcript() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    thread::sleep(Duration::from_millis(5));

    let mut newer = sample("s1", "/tmp/a", "Newer");
    newer.blocks = json!([
        { "id": "u", "role": "user", "text": "from window A" },
        { "id": "a", "role": "assistant", "text": "answer A" }
    ]);
    upsert_session(&conn, &newer).unwrap();

    let mut stale = sample("s1", "/tmp/a", "Stale");
    stale.expected_updated_at = Some(first.updated_at);
    stale.blocks = json!([
        { "id": "u", "role": "user", "text": "from window B" }
    ]);
    let error = upsert_session(&conn, &stale).unwrap_err();
    assert!(
        error.to_string().contains("changed in another window"),
        "unexpected error: {error}"
    );
    let stored = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(stored.title, "Newer");
    assert_eq!(stored.blocks.as_array().unwrap().len(), 2);
}

#[test]
fn metadata_only_save_advances_updated_at() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    thread::sleep(Duration::from_millis(5));

    // Same transcript and queue, only the title changed.
    let renamed = upsert_session(&conn, &sample("s1", "/tmp/a", "Renamed")).unwrap();
    assert!(
        renamed.updated_at > first.updated_at,
        "a metadata-only save must advance updated_at"
    );
    assert_eq!(renamed.title, "Renamed");
}

#[test]
fn stale_metadata_save_cannot_revert_a_rename() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    thread::sleep(Duration::from_millis(5));

    // Window B only renames the session; blocks and queue stay identical.
    let renamed = upsert_session(&conn, &sample("s1", "/tmp/a", "Renamed in B")).unwrap();

    // Window A still holds the revision it loaded and saves its old title.
    let mut stale = sample("s1", "/tmp/a", "Stale A");
    stale.expected_updated_at = Some(first.updated_at);
    let error = upsert_session(&conn, &stale).unwrap_err();
    assert!(
        error.to_string().contains("changed in another window"),
        "unexpected error: {error}"
    );

    let stored = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(stored.title, "Renamed in B");
    assert_eq!(stored.updated_at, renamed.updated_at);
}

#[test]
fn save_with_the_current_expected_revision_succeeds() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    thread::sleep(Duration::from_millis(5));

    let mut current = sample("s1", "/tmp/a", "Current");
    current.expected_updated_at = Some(first.updated_at);
    let saved = upsert_session(&conn, &current).unwrap();
    assert_eq!(saved.title, "Current");
    assert!(saved.updated_at > first.updated_at);
}

#[test]
fn deleted_session_cannot_be_resurrected_by_a_stale_save() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    delete_session(&conn, "s1").unwrap();

    // A late autosave from another window still carries the deleted revision.
    let mut late = sample("s1", "/tmp/a", "Late save");
    late.expected_updated_at = Some(first.updated_at);
    let error = upsert_session(&conn, &late).unwrap_err();
    assert!(
        error.to_string().contains("deleted in another window"),
        "unexpected error: {error}"
    );
    assert!(get_session(&conn, "s1").unwrap().is_none());

    // A genuinely new session has no expected revision and still inserts.
    let created = upsert_session(&conn, &sample("s2", "/tmp/a", "New")).unwrap();
    assert_eq!(created.id, "s2");
    assert!(get_session(&conn, "s2").unwrap().is_some());
}

#[test]
fn new_session_still_inserts_without_an_expected_revision() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let created = upsert_session(&conn, &sample("fresh", "/tmp/a", "Fresh")).unwrap();
    assert_eq!(created.created_at, created.updated_at);
    assert_eq!(get_session(&conn, "fresh").unwrap().unwrap().title, "Fresh");
}

#[test]
fn saving_a_loaded_transcript_keeps_its_omitted_tool_output() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let output = "line\n".repeat(1_000);
    let mut row = sample("s1", "/tmp/a", "First");
    row.blocks = json!([
        { "id": "u", "role": "user", "text": "run" },
        { "id": "t", "role": "tool", "text": "npm test",
          "tool": { "kind": "execute", "status": "completed", "detail": output } }
    ]);
    upsert_session(&conn, &row).unwrap();

    // What `session_get` hands the transcript.
    let mut loaded = get_session(&conn, "s1").unwrap().unwrap().blocks;
    crate::tool_detail::omit_large_details(&mut loaded);
    assert!(loaded[1]["tool"].get("detail").is_none());
    loaded
        .as_array_mut()
        .unwrap()
        .push(json!({ "id": "a", "role": "assistant", "text": "done" }));
    row.blocks = loaded;
    upsert_session(&conn, &row).unwrap();

    let stored = get_session(&conn, "s1").unwrap().unwrap().blocks;
    assert_eq!(stored[1]["tool"]["detail"], output);
    assert!(stored[1]["tool"].get("detailOmitted").is_none());
    assert_eq!(stored[2]["text"], "done");
    assert_eq!(
        crate::tool_detail::stored_detail(&conn, "s1", "t", None).unwrap(),
        Some(output)
    );
}

#[test]
fn context_usage_round_trips() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut row = sample("s1", "/tmp/a", "First");
    row.context_used = Some(29_821);
    row.context_window = Some(1_000_000);
    row.context_prompt = Some(29_500);
    row.context_cached = Some(28_000);
    row.context_generated = Some(321);
    row.context_cache_write = Some(1_234);
    row.context_reasoning = Some(56);
    upsert_session(&conn, &row).unwrap();
    let stored = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(stored.context_used, Some(29_821));
    assert_eq!(stored.context_window, Some(1_000_000));
    assert_eq!(stored.context_prompt, Some(29_500));
    assert_eq!(stored.context_cached, Some(28_000));
    assert_eq!(stored.context_generated, Some(321));
    assert_eq!(stored.context_cache_write, Some(1_234));
    assert_eq!(stored.context_reasoning, Some(56));
}

#[test]
fn queued_messages_round_trip_and_clear_without_changing_the_transcript() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut row = sample("queued", "/tmp/a", "Conversation");
    row.queued_messages = vec![
        json!({"id":"first", "text":"One", "attachments":[]}),
        json!({"id":"second", "text":"", "attachments":[{"id":"image", "kind":"image", "data":"bytes"}], "error":"Offline"}),
    ];
    row.queue_status = Some("paused".into());
    upsert_session(&conn, &row).unwrap();
    let stored = get_session(&conn, "queued").unwrap().unwrap();
    assert_eq!(stored.queued_messages, row.queued_messages);
    assert_eq!(stored.queue_status.as_deref(), Some("paused"));
    assert_eq!(stored.blocks, row.blocks);

    row.queued_messages.clear();
    row.queue_status = None;
    upsert_session(&conn, &row).unwrap();
    let stored = get_session(&conn, "queued").unwrap().unwrap();
    assert!(stored.queued_messages.is_empty());
    assert_eq!(stored.queue_status, None);
    assert_eq!(stored.blocks, row.blocks);
}

#[test]
fn sidebar_visibility_round_trips_without_hiding_session_access() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mut row = sample("hidden", "/tmp/a", "Review");
    row.sidebar_hidden = true;
    row.linked_work_item = Some(json!({"kind": "pr", "repo": "a/b", "number": 1}));
    assert!(upsert_session(&conn, &row).unwrap().sidebar_hidden);
    assert!(list_by_project(&conn, &row.cwd).unwrap()[0].sidebar_hidden);
    assert!(list_linked(&conn).unwrap()[0].sidebar_hidden);
    let stored = get_session(&conn, &row.id).unwrap().unwrap();
    assert!(stored.sidebar_hidden);
    assert_eq!(stored.blocks, row.blocks);
    row.title = "Review complete".into();
    upsert_session(&conn, &row).unwrap();
    assert!(get_session(&conn, &row.id).unwrap().unwrap().sidebar_hidden);
}

#[test]
fn sidebar_visibility_migration_keeps_existing_sessions_visible() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    upsert_session(&conn, &sample("existing", "/tmp/a", "Existing")).unwrap();
    conn.execute_batch(
        "DROP INDEX sessions_cwd_cover_idx;
         ALTER TABLE sessions DROP COLUMN sidebar_hidden;
         DELETE FROM schema_migrations WHERE version = 19;",
    )
    .unwrap();
    migrate(&conn).unwrap();
    migrate(&conn).unwrap();
    assert!(!list_by_project(&conn, "/tmp/a").unwrap()[0].sidebar_hidden);
    assert!(
        !get_session(&conn, "existing")
            .unwrap()
            .unwrap()
            .sidebar_hidden
    );
}

#[test]
fn linked_work_item_round_trips() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut row = sample("s1", "/tmp/a", "Fix PR");
    row.linked_work_item = Some(json!({
        "kind": "pr",
        "repo": "sst/opencode",
        "number": 42,
        "url": "https://github.com/sst/opencode/pull/42"
    }));

    let summary = upsert_session(&conn, &row).unwrap();
    assert_eq!(summary.linked_work_item, row.linked_work_item);
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert_eq!(listed[0].linked_work_item, row.linked_work_item);
    let stored = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(stored.linked_work_item, row.linked_work_item);
}

#[test]
fn linked_work_item_can_be_set_and_removed_without_rewriting_the_session() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "Fix PR")).unwrap();
    let linked = json!({
        "kind": "pr",
        "repo": "sst/opencode",
        "number": 42,
        "url": "https://github.com/sst/opencode/pull/42"
    });

    set_linked_work_item(&conn, "s1", Some(&linked)).unwrap();
    assert_eq!(
        get_session(&conn, "s1").unwrap().unwrap().linked_work_item,
        Some(linked)
    );

    set_linked_work_item(&conn, "s1", None).unwrap();
    assert_eq!(
        get_session(&conn, "s1").unwrap().unwrap().linked_work_item,
        None
    );
}

#[test]
fn automation_id_round_trips() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut row = sample("s1", "/tmp/a", "Nightly review");
    row.automation_id = Some("automation-id".into());

    let summary = upsert_session(&conn, &row).unwrap();
    assert_eq!(summary.automation_id.as_deref(), Some("automation-id"));
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert_eq!(listed[0].automation_id.as_deref(), Some("automation-id"));
    let stored = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(stored.automation_id.as_deref(), Some("automation-id"));
}

#[test]
fn list_linked_finds_threads_across_projects() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let linked = json!({
        "kind": "pr",
        "repo": "sst/opencode",
        "number": 42,
        "url": "https://github.com/sst/opencode/pull/42"
    });
    let mut first = sample("s1", "/tmp/a", "First");
    first.linked_work_item = Some(linked.clone());
    let mut second = sample("s2", "/tmp/b", "Second");
    second.linked_work_item = Some(linked);
    upsert_session(&conn, &first).unwrap();
    upsert_session(&conn, &second).unwrap();
    upsert_session(&conn, &sample("s3", "/tmp/a", "Unlinked")).unwrap();

    let rows = list_linked(&conn).unwrap();
    assert_eq!(rows.len(), 2);
    assert!(rows.iter().any(|row| row.id == "s1"));
    assert!(rows.iter().any(|row| row.id == "s2"));
    assert!(rows.iter().all(|row| row.linked_work_item.is_some()));
}

#[test]
fn context_usage_is_absent_until_a_harness_reports() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    let stored = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(stored.context_used, None);
    assert_eq!(stored.context_window, None);
}

#[test]
fn migration_v3_adds_context_columns() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 3",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
}

#[test]
fn identical_save_keeps_updated_at() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    thread::sleep(Duration::from_millis(5));
    let second = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    assert_eq!(second.updated_at, first.updated_at);
}

#[test]
fn empty_transcript_save_preserves_the_stored_draft_revision() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "Draft");
    session.blocks = json!([]);
    let first = upsert_session(&conn, &session).unwrap();
    // The Mono path saves this empty header first and derives `is_draft` from
    // `mono_blocks` afterwards. That derived flag must not look like a change
    // on the next identical save.
    conn.execute("UPDATE sessions SET is_draft = 1 WHERE id = 's1'", [])
        .unwrap();
    thread::sleep(Duration::from_millis(5));
    let second = upsert_session(&conn, &session).unwrap();
    assert_eq!(second.updated_at, first.updated_at);
}

#[test]
fn model_change_with_same_blocks_advances_updated_at() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let first = upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    thread::sleep(Duration::from_millis(5));
    let mut next = sample("s1", "/tmp/a", "First");
    next.model = "gpt-5.4".into();
    let second = upsert_session(&conn, &next).unwrap();
    assert!(second.updated_at > first.updated_at);
    assert_eq!(second.model, "gpt-5.4");
    assert_eq!(
        second.updated_at,
        get_session(&conn, "s1").unwrap().unwrap().updated_at
    );
}

#[test]
fn list_does_not_sum_write_preview_diffs() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "Diffs");
    session.blocks = json!([
        { "id": "b1", "role": "user", "text": "edit it" },
        {
            "id": "b2",
            "role": "tool",
            "text": "",
            "tool": {
                "preview": {
                    "kind": "write",
                    "path": "src/a.ts",
                    "additions": 12,
                    "deletions": 3
                }
            }
        }
    ]);
    let summary = upsert_session(&conn, &session).unwrap();
    assert_eq!(summary.additions, 0);
    assert_eq!(summary.deletions, 0);
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert_eq!(listed[0].additions, 0);
    assert_eq!(listed[0].deletions, 0);
}

#[test]
fn list_by_project_filters_and_orders() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "A1")).unwrap();
    thread::sleep(Duration::from_millis(5));
    upsert_session(&conn, &sample("s2", "/tmp/a", "A2")).unwrap();
    upsert_session(&conn, &sample("s3", "/tmp/b", "B1")).unwrap();
    let mut empty = sample("s4", "/tmp/a", "Empty");
    empty.blocks = json!([]);
    upsert_session(&conn, &empty).unwrap();
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert_eq!(listed.len(), 2);
    assert_eq!(listed[0].id, "s2");
    assert_eq!(listed[1].id, "s1");
}

#[test]
fn listing_computes_git_before_locking_the_session_store() {
    let store = Arc::new(SessionStore::open_in_memory().unwrap());
    let (started_tx, started_rx) = std::sync::mpsc::channel();
    let worker = {
        let store = Arc::clone(&store);
        thread::spawn(move || {
            super::records::session_list_by_project_with_git_provider(&store, "/tmp/a", |_| {
                started_tx.send(()).unwrap();
                thread::sleep(Duration::from_millis(250));
                GitInfo::default()
            })
        })
    };

    started_rx
        .recv_timeout(Duration::from_secs(2))
        .expect("git computation should start");
    let guard = store.conn.try_lock();
    assert!(
        guard.is_ok(),
        "git info must be computed before the session store lock"
    );
    drop(guard);
    worker.join().unwrap().unwrap();
}

#[cfg(unix)]
#[test]
fn listing_keeps_the_store_lock_free_while_git_runs() {
    use std::os::unix::fs::PermissionsExt;

    let root = std::env::temp_dir().join(format!("kernelcode-list-git-{}", uuid::Uuid::new_v4()));
    let bin = root.join("bin");
    let repo = root.join("repo");
    std::fs::create_dir_all(&bin).unwrap();
    std::fs::create_dir_all(&repo).unwrap();
    let marker = root.join("git-started");
    let fake = bin.join("git");
    let script = format!(
        "#!/bin/sh\nprintf x >> '{}'\nsleep 1\nexit 1\n",
        marker.display()
    );
    std::fs::write(&fake, script).unwrap();
    std::fs::set_permissions(&fake, std::fs::Permissions::from_mode(0o755)).unwrap();

    // Run the probe in a child process so replacing PATH cannot leak into the
    // other tests: git_cmd reads the process-wide PATH at call time.
    let path = std::env::join_paths(std::iter::once(bin.clone()).chain(std::env::split_paths(
        &std::env::var_os("PATH").unwrap_or_default(),
    )))
    .unwrap();
    let status = std::process::Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "session_store::tests::listing_git_lock_probe",
            "--nocapture",
        ])
        .env("KERNELCODE_LISTING_GIT_PROBE", "1")
        .env("KERNELCODE_LISTING_GIT_MARKER", &marker)
        .env("KERNELCODE_LISTING_GIT_CWD", &repo)
        .env("PATH", path)
        .status()
        .expect("the isolated listing probe should run");
    let _ = std::fs::remove_dir_all(&root);
    assert!(status.success(), "the isolated listing probe failed");
}

/// Child half of `listing_keeps_the_store_lock_free_while_git_runs`. It only
/// runs when re-executed with a fake `git` first in PATH.
#[cfg(unix)]
#[test]
fn listing_git_lock_probe() {
    if std::env::var_os("KERNELCODE_LISTING_GIT_PROBE").is_none() {
        return;
    }
    let Some(marker) = std::env::var_os("KERNELCODE_LISTING_GIT_MARKER") else {
        return;
    };
    let cwd = std::env::var("KERNELCODE_LISTING_GIT_CWD").unwrap();
    let store = Arc::new(SessionStore::open_in_memory().unwrap());
    {
        let conn = store.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO sessions (
               id, cwd, harness, model, runtime_mode, title,
               blocks_json, created_at, updated_at, has_user_message
             ) VALUES ('listed', ?1, 'opencode', 'test', 'full-access', 'Listed', '[]', 1, 1, 1)",
            [&cwd],
        )
        .unwrap();
    }

    let worker = {
        let store = Arc::clone(&store);
        let cwd = cwd.clone();
        thread::spawn(move || {
            super::records::session_list_by_project_with_git_provider(
                &store,
                &cwd,
                super::records::git_info_for_cwd,
            )
        })
    };

    let deadline = Instant::now() + Duration::from_secs(5);
    while !std::path::Path::new(&marker).exists() {
        assert!(Instant::now() < deadline, "fake git did not start");
        thread::sleep(Duration::from_millis(5));
    }
    let guard = store.conn.try_lock();
    assert!(
        guard.is_ok(),
        "the session store lock must stay free while git runs"
    );
    drop(guard);
    let listed = worker.join().unwrap().unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, "listed");
    assert_eq!(
        std::fs::read_to_string(&marker).unwrap(),
        "x",
        "git must run once, before the lock; listing itself must not spawn it"
    );
}

#[test]
fn delete_removes_session() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    delete_session(&conn, "s1").unwrap();
    assert!(get_session(&conn, "s1").unwrap().is_none());
    assert!(list_by_project(&conn, "/tmp/a").unwrap().is_empty());
}

#[test]
fn deleting_a_session_never_deletes_images_owned_by_another_session() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let root = std::env::temp_dir().join(format!(
        "kernelcode-session-images-{}",
        uuid::Uuid::new_v4()
    ));
    let images = root.join("generated-images");
    std::fs::create_dir_all(&images).unwrap();
    let root = root.canonicalize().unwrap();
    let images = root.join("generated-images");
    let image_a = images.join("a.png");
    let image_b = images.join("b.png");
    std::fs::write(&image_a, b"a").unwrap();
    std::fs::write(&image_b, b"b").unwrap();
    let path_a = image_a.to_string_lossy().into_owned();
    let path_b = image_b.to_string_lossy().into_owned();

    let mut session_a = sample("a", "/tmp/a", "A");
    session_a.blocks = json!([
        { "id": "image-a", "role": "image", "image": { "path": path_a } }
    ]);
    // Session B keeps its image only in the indexed transcript, so the delete
    // path has to consult both sources before filtering the caller list.
    let mut session_b = sample("b", "/tmp/a", "B");
    session_b.blocks = json!([
        { "id": "image-b", "role": "image", "image": { "path": path_b } }
    ]);
    upsert_session(&conn, &session_a).unwrap();
    upsert_session(&conn, &session_b).unwrap();
    crate::mono_transcript::migrate_transcript(&conn, "b").unwrap();

    let record_b = get_session(&conn, "b").unwrap();
    assert_eq!(
        super::records::session_image_paths_for_delete(&conn, "b", record_b.as_ref(), &[]).unwrap(),
        vec![path_b.clone()],
        "the indexed transcript is a source of owned images"
    );

    let record_a = get_session(&conn, "a").unwrap();
    let paths = super::records::session_image_paths_for_delete(
        &conn,
        "a",
        record_a.as_ref(),
        std::slice::from_ref(&path_b),
    )
    .unwrap();
    delete_session(&conn, "a").unwrap();
    crate::fs::delete_generated_images_in(&images, &paths).unwrap();

    assert!(get_session(&conn, "a").unwrap().is_none());
    assert!(get_session(&conn, "b").unwrap().is_some());
    assert!(
        !image_a.exists(),
        "the deleted session's own image goes away"
    );
    assert!(image_b.exists(), "another session's image must survive");
    assert_eq!(paths, vec![path_a.clone()]);

    std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn unknown_sessions_cannot_delete_generated_images() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let record = get_session(&conn, "missing").unwrap();
    let paths = super::records::session_image_paths_for_delete(
        &conn,
        "missing",
        record.as_ref(),
        &["/tmp/generated-images/other-session.png".into()],
    )
    .unwrap();
    assert!(paths.is_empty());
}

#[test]
fn deleting_a_session_without_images_still_works() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("plain", "/tmp/a", "Plain")).unwrap();
    let record = get_session(&conn, "plain").unwrap();
    let paths =
        super::records::session_image_paths_for_delete(&conn, "plain", record.as_ref(), &[])
            .unwrap();
    assert!(paths.is_empty());
    delete_session(&conn, "plain").unwrap();
    assert!(get_session(&conn, "plain").unwrap().is_none());
}

#[test]
fn deleting_a_lead_releases_current_and_earlier_workers() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    for id in ["lead", "earlier", "current", "other-lead", "other-worker"] {
        let mut session = sample(id, "/tmp/a", id);
        session.linked_work_item = Some(json!({"kind": "pr", "number": 1}));
        if ["earlier", "current"].contains(&id) {
            session.blocks = json!([{"id":"u","role":"user","text":"Keep this transcript","orchestrationLeadId":"lead"}]);
        }
        upsert_session(&conn, &session).unwrap();
    }
    save_orchestration(
        &conn,
        "lead",
        &json!({"status":"stopped","tasks":[{"id":"task","sessionId":"current"}]}),
    )
    .unwrap();
    let other = json!({"status":"active","tasks":[{"id":"other-task","sessionId":"other-worker"}]});
    save_orchestration(&conn, "other-lead", &other).unwrap();
    delete_session(&conn, "lead").unwrap();

    for id in ["earlier", "current"] {
        let worker = get_session(&conn, id).unwrap().unwrap();
        assert!(worker.orchestration_lead_id.is_none());
        assert!(worker.blocks[0].get("orchestrationLeadId").is_none());
        assert_eq!(worker.blocks[0]["text"], "Keep this transcript");
        assert!(list_by_project(&conn, "/tmp/a")
            .unwrap()
            .iter()
            .any(|row| row.id == id));
        assert!(list_linked(&conn).unwrap().iter().any(|row| row.id == id));
    }
    assert!(orchestration_summary(&conn, "lead").unwrap().is_none());
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM orchestration_runs WHERE lead_id = 'lead'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 0);
    assert_eq!(
        worker_parent(&conn, "other-worker").unwrap().as_deref(),
        Some("other-lead")
    );
    let raw: String = conn
        .query_row(
            "SELECT state FROM orchestration_runs WHERE lead_id = 'other-lead'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(serde_json::from_str::<Value>(&raw).unwrap(), other);
    migrate(&conn).unwrap();
    assert!(worker_parent(&conn, "current").unwrap().is_none());
}

#[test]
fn deleting_a_worker_prunes_parent_state_and_does_not_release_dependencies() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    for id in ["lead", "worker", "dependent", "earlier"] {
        upsert_session(&conn, &sample(id, "/tmp/a", id)).unwrap();
    }
    remember_worker(&conn, "earlier", "lead").unwrap();
    save_orchestration(
        &conn,
        "lead",
        &json!({"status":"active", "requests":{"old":{"result":"worker"}}, "tasks":[
            {"id":"task", "sessionId":"worker", "status":"running", "dependsOn":[]},
            {"id":"next", "sessionId":"dependent", "status":"queued", "dependsOn":["task"]}
        ]}),
    )
    .unwrap();
    delete_session(&conn, "worker").unwrap();
    assert!(get_session(&conn, "worker").unwrap().is_none());
    assert!(worker_parent(&conn, "worker").unwrap().is_none());
    assert_eq!(
        worker_parent(&conn, "earlier").unwrap().as_deref(),
        Some("lead")
    );
    let raw: String = conn
        .query_row(
            "SELECT state FROM orchestration_runs WHERE lead_id = 'lead'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let run: Value = serde_json::from_str(&raw).unwrap();
    assert_eq!(run["status"], "stopped");
    assert_eq!(run["requests"], json!({}));
    assert_eq!(run["tasks"].as_array().unwrap().len(), 1);
    assert_eq!(run["tasks"][0]["sessionId"], "dependent");
    assert_eq!(run["tasks"][0]["status"], "cancelled");
    assert_eq!(run["tasks"][0]["dependsOn"], json!([]));
    let summary = orchestration_summary(&conn, "lead").unwrap().unwrap();
    assert_eq!(summary["tasks"].as_array().unwrap().len(), 1);
    assert_eq!(summary["tasks"][0]["sessionId"], "dependent");
    assert_eq!(summary["tasks"][0]["status"], "cancelled");
}

#[test]
fn failed_session_deletion_rolls_back_orchestration_cleanup() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    for id in ["lead", "worker"] {
        upsert_session(&conn, &sample(id, "/tmp/a", id)).unwrap();
    }
    save_orchestration(
        &conn,
        "lead",
        &json!({"status":"stopped", "tasks":[{"id":"task", "sessionId":"worker"}]}),
    )
    .unwrap();
    conn.execute_batch("CREATE TRIGGER reject_delete BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT, 'test failure'); END;").unwrap();
    for id in ["lead", "worker"] {
        assert!(delete_session(&conn, id).is_err());
        assert!(get_session(&conn, id).unwrap().is_some());
        assert_eq!(
            worker_parent(&conn, "worker").unwrap().as_deref(),
            Some("lead")
        );
        assert_eq!(
            orchestration_summary(&conn, "lead").unwrap().unwrap()["tasks"][0]["sessionId"],
            "worker"
        );
    }
}

#[test]
fn migration_v6_adds_archived_column() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 6",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
    let archived: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('sessions') WHERE name = 'archived'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(archived, 1);
}

#[test]
fn migration_v7_adds_worktree_cwd_column() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 7",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
    let column: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('sessions') WHERE name = 'worktree_cwd'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(column, 1);
}

#[test]
fn removed_worktree_state_round_trips_and_can_be_reselected() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "First");
    session.worktree_cwd = Some("/tmp/a-worktrees/feature".into());
    session.worktree_removed = true;
    session.branch = Some("stale-branch".into());
    let summary = upsert_session(&conn, &session).unwrap();
    assert!(summary.worktree_removed);
    assert!(summary.branch.is_none());
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert!(listed[0].worktree_removed);
    assert!(listed[0].branch.is_none());
    let restored = get_session(&conn, "s1").unwrap().unwrap();
    assert!(restored.worktree_removed);
    assert_eq!(restored.blocks, session.blocks);
    session.worktree_removed = false;
    session.worktree_cwd = None;
    session.branch = Some("main".into());
    upsert_session(&conn, &session).unwrap();
    let restored = get_session(&conn, "s1").unwrap().unwrap();
    assert!(!restored.worktree_removed);
    assert_eq!(restored.branch.as_deref(), Some("main"));
}

#[test]
fn list_linked_hides_a_stale_branch_once_the_worktree_is_removed() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("linked", "/tmp/a", "Linked");
    session.linked_work_item = Some(json!({"kind": "pr", "number": 1}));
    upsert_session(&conn, &session).unwrap();
    // Legacy rows can carry a branch alongside a removal flag; the linked
    // view must treat it like the project view and hide it.
    conn.execute(
        "UPDATE sessions SET worktree_removed = 1, branch = 'stale' WHERE id = 'linked'",
        [],
    )
    .unwrap();
    let rows = list_linked(&conn).unwrap();
    assert_eq!(rows.len(), 1);
    assert!(rows[0].worktree_removed);
    assert!(rows[0].branch.is_none());
}

#[test]
fn archive_round_trips_and_survives_upsert() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    set_archived(&conn, "s1", true).unwrap();
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert!(listed[0].archived);
    let mut next = sample("s1", "/tmp/a", "Updated");
    next.blocks = json!([
        { "id": "b1", "role": "user", "text": "hello" },
        { "id": "b2", "role": "assistant", "text": "world" }
    ]);
    let summary = upsert_session(&conn, &next).unwrap();
    assert!(summary.archived);
    assert_eq!(summary.title, "Updated");
    set_archived(&conn, "s1", false).unwrap();
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert!(!listed[0].archived);
}

#[test]
fn migration_v11_adds_pinned_column() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 11",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
    let pinned: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('sessions') WHERE name = 'pinned'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(pinned, 1);
}

#[test]
fn pin_round_trips_and_survives_upsert() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "First")).unwrap();
    set_pinned(&conn, "s1", true).unwrap();
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert!(listed[0].pinned);
    let mut next = sample("s1", "/tmp/a", "Updated");
    next.blocks = json!([
        { "id": "b1", "role": "user", "text": "hello" },
        { "id": "b2", "role": "assistant", "text": "world" }
    ]);
    let summary = upsert_session(&conn, &next).unwrap();
    assert!(summary.pinned);
    assert_eq!(summary.title, "Updated");
    set_pinned(&conn, "s1", false).unwrap();
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert!(!listed[0].pinned);
}

#[test]
fn get_round_trips_blocks_provider_session_and_account() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "First");
    session.provider_account_id = Some("account-work".into());
    upsert_session(&conn, &session).unwrap();
    let record = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(record.id, "s1");
    assert_eq!(record.provider_session_id.as_deref(), Some("acp-session-1"));
    assert_eq!(record.provider_account_id.as_deref(), Some("account-work"));
    assert_eq!(record.model_settings["thinking"], "high");
    assert_eq!(record.blocks.as_array().unwrap().len(), 1);
    assert_eq!(record.blocks[0]["text"], "hello");
}

#[test]
fn upsert_snapshots_git_branch() {
    let dir = std::env::temp_dir().join(format!(
        "kernelcode-session-git-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let init = std::process::Command::new("git")
        .args(["init"])
        .current_dir(&dir)
        .output();
    let Ok(init) = init else {
        let _ = std::fs::remove_dir_all(&dir);
        return;
    };
    if !init.status.success() {
        let _ = std::fs::remove_dir_all(&dir);
        return;
    }
    let head = std::process::Command::new("git")
        .args(["symbolic-ref", "HEAD", "refs/heads/fix-sidebar"])
        .current_dir(&dir)
        .status();
    if head.map(|status| !status.success()).unwrap_or(true) {
        let _ = std::fs::remove_dir_all(&dir);
        return;
    }
    let origin = std::process::Command::new("git")
        .args([
            "remote",
            "add",
            "origin",
            "https://github.com/acme/widget.git",
        ])
        .current_dir(&dir)
        .status();
    if origin.map(|status| !status.success()).unwrap_or(true) {
        let _ = std::fs::remove_dir_all(&dir);
        return;
    }

    let cwd = dir.to_string_lossy().into_owned();
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let summary = upsert_session(&conn, &sample("s1", &cwd, "First")).unwrap();
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(summary.branch.as_deref(), Some("fix-sidebar"));
    assert_eq!(summary.repo.as_deref(), Some("widget"));
}

#[test]
fn upsert_keeps_session_branch_and_worktree() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "First");
    session.branch = Some("feat/picker".into());
    session.worktree_cwd = Some("/tmp/a-feat".into());
    let summary = upsert_session(&conn, &session).unwrap();
    assert_eq!(summary.branch.as_deref(), Some("feat/picker"));
    assert_eq!(summary.worktree_cwd.as_deref(), Some("/tmp/a-feat"));
    let record = get_session(&conn, "s1").unwrap().unwrap();
    assert_eq!(record.branch.as_deref(), Some("feat/picker"));
    assert_eq!(record.worktree_cwd.as_deref(), Some("/tmp/a-feat"));
    let listed = list_by_project(&conn, "/tmp/a").unwrap();
    assert_eq!(listed[0].branch.as_deref(), Some("feat/picker"));
    assert_eq!(listed[0].worktree_cwd.as_deref(), Some("/tmp/a-feat"));
}

#[test]
fn rebase_project_moves_saved_sessions_to_the_renamed_path() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("moved", "/tmp/old", "Moved")).unwrap();
    upsert_session(&conn, &sample("other", "/tmp/other", "Other")).unwrap();
    replace_in_flight(
        &mut conn,
        "main",
        &[InFlightSession {
            session_id: "moved".into(),
            cwd: "/tmp/old".into(),
        }],
    )
    .unwrap();

    rebase_project(&conn, "/tmp/old", "/tmp/new").unwrap();

    assert!(list_by_project(&conn, "/tmp/old").unwrap().is_empty());
    assert_eq!(list_by_project(&conn, "/tmp/new").unwrap()[0].id, "moved");
    assert_eq!(list_by_project(&conn, "/tmp/other").unwrap()[0].id, "other");
    let in_flight = take_in_flight(&mut conn).unwrap();
    assert_eq!(in_flight[0].cwd, "/tmp/new");
}

#[test]
fn migration_v4_creates_in_flight_table() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 4",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
    let table: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'in_flight_sessions'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(table, 1);
}

#[test]
fn migration_v22_rebuilds_legacy_in_flight_rows_as_main() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    conn.execute_batch(
        "DROP TABLE in_flight_sessions;
         CREATE TABLE in_flight_sessions (
           session_id TEXT PRIMARY KEY,
           cwd TEXT NOT NULL,
           sort_index INTEGER NOT NULL
         );
         INSERT INTO in_flight_sessions (session_id, cwd, sort_index)
           VALUES ('second', '/tmp/b', 1), ('first', '/tmp/a', 0);
         DELETE FROM schema_migrations WHERE version = 22;",
    )
    .unwrap();

    migrate(&conn).unwrap();
    // The rebuild only happens once; a second open must not duplicate rows.
    migrate(&conn).unwrap();

    let rows: Vec<(String, String, String, i64)> = {
        let mut statement = conn
            .prepare(
                "SELECT session_id, cwd, owner, sort_index FROM in_flight_sessions
                 ORDER BY sort_index ASC, session_id ASC",
            )
            .unwrap();
        let mapped = statement
            .query_map([], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
            })
            .unwrap();
        mapped.collect::<rusqlite::Result<Vec<_>>>().unwrap()
    };
    assert_eq!(
        rows,
        vec![
            ("first".into(), "/tmp/a".into(), "main".into(), 0),
            ("second".into(), "/tmp/b".into(), "main".into(), 1),
        ],
        "legacy refs must survive the rebuild as the main window's snapshot"
    );
    let version: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 22",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(version, 1);
}

fn in_flight(session_id: &str, cwd: &str) -> InFlightSession {
    InFlightSession {
        session_id: session_id.into(),
        cwd: cwd.into(),
    }
}

#[test]
fn in_flight_set_take_is_ordered_and_destructive() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    replace_in_flight(
        &mut conn,
        "main",
        &[in_flight("s2", "/tmp/b"), in_flight("s1", "/tmp/a")],
    )
    .unwrap();
    let first = take_in_flight(&mut conn).unwrap();
    assert_eq!(first.len(), 2);
    assert_eq!(first[0].session_id, "s2");
    assert_eq!(first[0].cwd, "/tmp/b");
    assert_eq!(first[1].session_id, "s1");
    let second = take_in_flight(&mut conn).unwrap();
    assert!(second.is_empty());
}

#[test]
fn in_flight_list_does_not_clear() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    replace_in_flight(&mut conn, "main", &[in_flight("s1", "/tmp/a")]).unwrap();
    let listed = list_in_flight(&conn).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].session_id, "s1");
    let listed_again = list_in_flight(&conn).unwrap();
    assert_eq!(listed_again.len(), 1);
}

#[test]
fn in_flight_replace_clears_previous() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    replace_in_flight(&mut conn, "main", &[in_flight("old", "/tmp/old")]).unwrap();
    replace_in_flight(&mut conn, "main", &[]).unwrap();
    assert!(take_in_flight(&mut conn).unwrap().is_empty());
}

#[test]
fn in_flight_snapshots_from_two_windows_coexist() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    replace_in_flight(&mut conn, "win-a", &[in_flight("a", "/tmp/a")]).unwrap();
    replace_in_flight(&mut conn, "win-b", &[in_flight("b", "/tmp/b")]).unwrap();

    let listed = list_in_flight(&conn).unwrap();
    let ids: Vec<&str> = listed
        .iter()
        .map(|session| session.session_id.as_str())
        .collect();
    assert_eq!(
        ids,
        vec!["a", "b"],
        "one window's replace must not erase another window's refs"
    );
}

#[test]
fn replacing_one_window_keeps_other_windows_and_updates_its_own() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    replace_in_flight(&mut conn, "win-a", &[in_flight("a", "/tmp/old")]).unwrap();
    replace_in_flight(&mut conn, "win-b", &[in_flight("b", "/tmp/b")]).unwrap();
    replace_in_flight(&mut conn, "win-a", &[in_flight("a", "/tmp/new")]).unwrap();

    let listed = list_in_flight(&conn).unwrap();
    assert_eq!(listed.len(), 2);
    let updated = listed
        .iter()
        .find(|session| session.session_id == "a")
        .expect("window A keeps its session");
    assert_eq!(updated.cwd, "/tmp/new");
    assert!(
        listed.iter().any(|session| session.session_id == "b"),
        "window B must survive window A's second save"
    );
}

#[test]
fn the_same_session_can_be_in_flight_in_two_windows() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    replace_in_flight(&mut conn, "win-a", &[in_flight("shared", "/tmp/a")]).unwrap();
    replace_in_flight(&mut conn, "win-b", &[in_flight("shared", "/tmp/b")]).unwrap();

    let rows: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM in_flight_sessions WHERE session_id = 'shared'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(
        rows, 2,
        "the composite primary key keeps one row per window"
    );

    let listed = list_in_flight(&conn).unwrap();
    assert_eq!(listed.len(), 1, "recovery deduplicates by session_id");
    assert_eq!(listed[0].cwd, "/tmp/a", "the first restore row wins");
}

#[test]
fn taking_in_flight_clears_every_window() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.conn.lock().unwrap();
    replace_in_flight(&mut conn, "win-a", &[in_flight("a", "/tmp/a")]).unwrap();
    replace_in_flight(&mut conn, "win-b", &[in_flight("b", "/tmp/b")]).unwrap();

    let taken = take_in_flight(&mut conn).unwrap();
    assert_eq!(taken.len(), 2);
    let rows: i64 = conn
        .query_row("SELECT COUNT(*) FROM in_flight_sessions", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(rows, 0);
    assert!(list_in_flight(&conn).unwrap().is_empty());
}

#[test]
fn migration_v5_creates_workspace_snapshot_table() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 5",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, 1);
    let table: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'workspace_snapshot'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(table, 1);
}

#[test]
fn workspace_snapshot_round_trips_and_replaces() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    set_workspace_snapshot(&conn, "main", r#"{"tabs":[{"id":"t1"}]}"#).unwrap();
    let first = get_workspace_snapshot(&conn, "main").unwrap().unwrap();
    assert!(first.contains("t1"));
    set_workspace_snapshot(&conn, "main", r#"{"tabs":[{"id":"t2"}]}"#).unwrap();
    let second = get_workspace_snapshot(&conn, "main").unwrap().unwrap();
    assert!(second.contains("t2"));
    assert!(!second.contains("t1"));
}

#[test]
fn workspace_snapshots_are_isolated_per_window() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    set_workspace_snapshot(&conn, "main", r#"{"tabs":[{"id":"main"}]}"#).unwrap();
    set_workspace_snapshot(&conn, "window-1", r#"{"tabs":[{"id":"second"}]}"#).unwrap();
    assert!(get_workspace_snapshot(&conn, "main")
        .unwrap()
        .unwrap()
        .contains("main"));
    assert!(get_workspace_snapshot(&conn, "window-1")
        .unwrap()
        .unwrap()
        .contains("second"));
    // A brand-new secondary window starts blank instead of cloning main.
    assert!(get_workspace_snapshot(&conn, "window-2").unwrap().is_none());
}

#[test]
fn migrate_creates_workspace_tables_when_versions_already_recorded() {
    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-stale-migrations-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&data_dir).unwrap();
    let path = data_dir.join("kernelcode.db");
    {
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
               version INTEGER PRIMARY KEY,
               applied_at INTEGER NOT NULL
             );
             CREATE TABLE sessions (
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
             INSERT INTO schema_migrations (version, applied_at)
               VALUES (1, 1), (2, 1), (3, 1), (4, 1), (5, 1);",
        )
        .unwrap();
    }
    let store = SessionStore::open(path.clone()).unwrap();
    let conn = store.conn.lock().unwrap();
    let inflight: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'in_flight_sessions'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let snapshot: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'workspace_snapshot'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    drop(conn);
    drop(store);
    let _ = std::fs::remove_dir_all(&data_dir);
    assert_eq!(inflight, 1);
    assert_eq!(snapshot, 1);
}

#[test]
fn migrate_recovers_when_a_column_landed_without_its_version_row() {
    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-partial-migration-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&data_dir).unwrap();
    let path = data_dir.join("kernelcode.db");
    {
        // v2/v3 ALTERs committed but their schema_migrations rows did not.
        // Re-running the old ALTERs used to abort startup with
        // "duplicate column name".
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
               version INTEGER PRIMARY KEY,
               applied_at INTEGER NOT NULL
             );
             CREATE TABLE sessions (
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
               updated_at INTEGER NOT NULL,
               branch TEXT,
               context_used INTEGER,
               context_window INTEGER
             );
             INSERT INTO schema_migrations (version, applied_at) VALUES (1, 1);",
        )
        .unwrap();
    }

    let store = SessionStore::open(path.clone()).expect("partial migration must recover");
    let conn = store.conn.lock().unwrap();
    let v2: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 2",
            [],
            |row| row.get(0),
        )
        .unwrap();
    let v3: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 3",
            [],
            |row| row.get(0),
        )
        .unwrap();
    drop(conn);
    drop(store);
    let _ = std::fs::remove_dir_all(&data_dir);
    assert_eq!((v2, v3), (1, 1));
}

#[test]
fn migrate_restores_the_covering_index_when_versions_already_recorded() {
    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-stale-index-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&data_dir).unwrap();
    let path = data_dir.join("kernelcode.db");
    {
        // A database that claims every version but carries none of the
        // columns or indexes those versions describe.
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
               version INTEGER PRIMARY KEY,
               applied_at INTEGER NOT NULL
             );
             CREATE TABLE sessions (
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
             INSERT INTO schema_migrations (version, applied_at)
               VALUES (1, 1), (2, 1), (3, 1), (4, 1), (5, 1), (6, 1), (7, 1),
                      (8, 1), (9, 1), (10, 1), (11, 1), (12, 1), (13, 1),
                      (14, 1), (15, 1), (16, 1), (17, 1), (18, 1);",
        )
        .unwrap();
    }
    let store = SessionStore::open(path.clone()).unwrap();
    let conn = store.conn.lock().unwrap();
    let index: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index'
               AND name = 'sessions_cwd_cover_idx'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(index, 1);
    upsert_session(&conn, &sample("s1", "/tmp/a", "Restored index")).unwrap();
    let result = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "Restored".into(),
            cwd: None,
            include_archived: false,
            search_owner: String::new(),
        },
    )
    .expect("unscoped search must not fail when the index was restored");
    assert!(result
        .hits
        .iter()
        .any(|hit| hit.session_id == "s1" && hit.kind == "conversation"));
    drop(conn);
    drop(store);
    let _ = std::fs::remove_dir_all(&data_dir);
}

#[test]
fn session_search_uses_a_query_only_read_connection() {
    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-session-read-conn-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&data_dir).unwrap();
    let path = data_dir.join("kernelcode.db");
    let store = SessionStore::open(path.clone()).unwrap();
    upsert_session(
        &store.conn.lock().unwrap(),
        &sample("s1", "/tmp/a", "Searchable title"),
    )
    .unwrap();

    let read_conn = store.read_conn.lock().unwrap();
    let conn = read_conn.as_ref().unwrap();
    let result = search_sessions_with_connection(
        conn,
        &SessionSearchOptions {
            query: "Searchable".into(),
            cwd: None,
            include_archived: false,
            search_owner: String::new(),
        },
        None,
    )
    .unwrap();

    assert!(result.hits.iter().any(|hit| hit.session_id == "s1"));
    assert!(conn
        .execute("UPDATE sessions SET title = 'nope' WHERE id = 's1'", [])
        .is_err());
    drop(read_conn);
    drop(store);
    let _ = std::fs::remove_dir_all(&data_dir);
}

#[test]
fn oversized_transcript_keeps_title_hit_without_hiding_older_messages() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut small = sample("small", "/tmp/a", "Needle title");
    small.blocks = json!([{ "id": "small", "role": "user", "text": "needle" }]);
    upsert_session(&conn, &small).unwrap();
    let mut huge = sample("huge", "/tmp/a", "Needle title");
    huge.blocks = json!([{
        "id": "huge",
        "role": "user",
        "text": "needle ".repeat(1_500_000),
    }]);
    upsert_session(&conn, &huge).unwrap();
    conn.execute("UPDATE sessions SET updated_at = 1 WHERE id = 'small'", [])
        .unwrap();
    conn.execute("UPDATE sessions SET updated_at = 2 WHERE id = 'huge'", [])
        .unwrap();

    let result = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "needle".into(),
            cwd: None,
            include_archived: false,
            search_owner: String::new(),
        },
    )
    .unwrap();

    assert!(result.truncated);
    assert!(result
        .hits
        .iter()
        .any(|hit| hit.session_id == "huge" && hit.kind == "conversation"));
    assert!(!result
        .hits
        .iter()
        .any(|hit| hit.session_id == "huge" && hit.kind == "message"));
    assert!(result
        .hits
        .iter()
        .any(|hit| hit.session_id == "small" && hit.kind == "message"));
}

#[test]
fn session_search_without_a_cwd_avoids_the_sessions_table() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let sql = format!("EXPLAIN QUERY PLAN {}", search_sessions_sql(false, false));
    let mut statement = conn.prepare(&sql).unwrap();
    let plan: Vec<String> = statement
        .query_map(
            params!["%needle%", MAX_SEARCH_BUFFER_BYTES as i64, 401i64],
            |row| row.get::<_, String>(3),
        )
        .unwrap()
        .map(|row| row.unwrap())
        .collect();
    assert!(plan
        .iter()
        .any(|step| step.contains("USING INDEX sessions_cwd_cover_idx")));
    for step in &plan {
        if step.contains("sessions") {
            assert!(step.contains("USING INDEX"), "table access: {step}");
        }
    }
}

#[test]
fn a_new_session_search_supersedes_the_same_owner() {
    let owner = "session-search-owner-test";
    let first = begin_session_search(owner).unwrap();
    assert!(first.is_current());
    let second = begin_session_search(owner).unwrap();
    assert!(!first.is_current());
    assert!(second.is_current());
    cancel_owned_session_search(owner);
    assert!(!second.is_current());
}

#[test]
fn a_completed_session_search_releases_its_token() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "Needle title")).unwrap();
    drop(conn);
    let owner = "completed-session-search-owner";

    let result = search_store(
        &store,
        &SessionSearchOptions {
            query: "Needle".into(),
            cwd: None,
            include_archived: false,
            search_owner: owner.into(),
        },
    )
    .unwrap();

    assert!(result
        .hits
        .iter()
        .any(|hit| hit.session_id == "s1" && hit.kind == "conversation"));
    assert!(!session_search_token_registered(owner));
}

#[test]
fn a_superseded_session_search_does_not_release_the_newer_token() {
    let owner = "superseded-release-owner";
    let first = begin_session_search(owner).unwrap();
    let second = begin_session_search(owner).unwrap();

    end_session_search(Some(&first));

    assert!(session_search_token_registered(owner));
    assert!(!first.is_current());
    assert!(second.is_current());
    cancel_owned_session_search(owner);
}

#[test]
fn cancelling_one_session_search_does_not_cancel_another() {
    let first = begin_session_search("first-session-owner").unwrap();
    let second = begin_session_search("second-session-owner").unwrap();

    cancel_owned_session_search("first-session-owner");

    assert!(!first.is_current());
    assert!(second.is_current());
}

#[test]
fn a_superseded_session_search_returns_no_hits() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "Searchable title")).unwrap();
    let owner = "superseded-session-search-test";
    let stale = begin_session_search(owner).unwrap();
    begin_session_search(owner);
    let options = SessionSearchOptions {
        query: "Searchable".into(),
        cwd: None,
        include_archived: false,
        search_owner: owner.into(),
    };

    let result = search_sessions_with_connection(&conn, &options, Some(&stale)).unwrap();

    assert!(result.hits.is_empty());
    assert!(!result.truncated);
    // The progress handler belongs to the search, not the shared connection.
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM sessions", [], |row| row.get(0))
        .unwrap();
    assert_eq!(count, 1);
    cancel_owned_session_search(owner);
}

#[test]
fn a_failed_session_search_releases_its_token() {
    let store = SessionStore::open_in_memory().unwrap();
    // Point the read connection at a database with no schema, so the search
    // fails inside SQLite. That error return is the path that used to skip
    // the release, and `SearchView` swallows the rejection.
    *store.read_conn.lock().unwrap() = Some(Connection::open_in_memory().unwrap());
    let owner = "failed-session-search-owner";

    let error = search_store(
        &store,
        &SessionSearchOptions {
            query: "Needle".into(),
            cwd: None,
            include_archived: false,
            search_owner: owner.into(),
        },
    );

    assert!(error.is_err(), "a search with no schema must fail");
    assert!(!session_search_token_registered(owner));
}

#[test]
fn a_test_helper_session_search_releases_its_token() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "Needle title")).unwrap();
    let owner = "helper-session-search-owner";

    let result = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "Needle".into(),
            cwd: None,
            include_archived: false,
            search_owner: owner.into(),
        },
    )
    .unwrap();

    assert!(result
        .hits
        .iter()
        .any(|hit| hit.session_id == "s1" && hit.kind == "conversation"));
    assert!(!session_search_token_registered(owner));
}

#[test]
fn search_uses_top_level_user_blocks_for_the_materialized_filter() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "Unrelated title");
    session.blocks = json!([
        { "id": "t1", "role": "tool", "text": "wrapper", "tool": {
            "preview": { "output": "nested role: user needle" }
        } }
    ]);
    upsert_session(&conn, &session).unwrap();

    let result = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "needle".into(),
            cwd: None,
            include_archived: false,
            search_owner: String::new(),
        },
    )
    .unwrap();

    assert!(result.hits.is_empty());
}

#[test]
fn search_finds_title_and_message_hits() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("s1", "/tmp/a", "Fix sidebar search");
    session.blocks = json!([
        { "id": "u1", "role": "user", "text": "Please search the sidebar filter chips" },
        { "id": "a1", "role": "assistant", "text": "I will look through the explorer next." }
    ]);
    upsert_session(&conn, &session).unwrap();
    upsert_session(&conn, &sample("s2", "/tmp/b", "Unrelated title")).unwrap();

    let result = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "sidebar".into(),
            cwd: None,
            include_archived: false,
            search_owner: String::new(),
        },
    )
    .unwrap();
    let kinds: Vec<_> = result
        .hits
        .iter()
        .map(|hit| {
            (
                hit.kind.as_str(),
                hit.session_id.as_str(),
                hit.block_id.as_deref(),
            )
        })
        .collect();
    assert!(kinds.contains(&("conversation", "s1", None)));
    assert!(kinds.contains(&("message", "s1", Some("u1"))));
    assert!(!result.hits.iter().any(|hit| hit.session_id == "s2"));
}

#[test]
fn search_matches_accented_case_insensitively() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    let mut session = sample("accent", "/tmp/a", "Ética e IA");
    session.blocks = json!([
        { "id": "u1", "role": "user", "text": "Über die Suche" }
    ]);
    upsert_session(&conn, &session).unwrap();

    let search = |query: &str| {
        search_sessions(
            &conn,
            &SessionSearchOptions {
                query: query.into(),
                cwd: None,
                include_archived: false,
                search_owner: String::new(),
            },
        )
        .unwrap()
    };
    assert!(search("ética")
        .hits
        .iter()
        .any(|hit| hit.session_id == "accent"));
    assert!(search("über")
        .hits
        .iter()
        .any(|hit| hit.session_id == "accent"));
}

#[test]
fn search_skips_inbox_ask_sessions_when_scoped_and_unscoped() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("ask", "/tmp/a", "Needle ask")).unwrap();
    upsert_session(&conn, &sample("chat", "/tmp/a", "Needle chat")).unwrap();
    conn.execute("UPDATE sessions SET inbox_ask = '{}' WHERE id = 'ask'", [])
        .unwrap();

    for cwd in [None, Some("/tmp/a".to_string())] {
        let result = search_sessions(
            &conn,
            &SessionSearchOptions {
                query: "Needle".into(),
                cwd,
                include_archived: false,
                search_owner: String::new(),
            },
        )
        .unwrap();
        assert!(result.hits.iter().all(|hit| hit.session_id == "chat"));
    }
}

#[test]
fn search_respects_cwd_and_skips_archived() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "Search project a")).unwrap();
    upsert_session(&conn, &sample("s2", "/tmp/b", "Search project b")).unwrap();
    set_archived(&conn, "s1", true).unwrap();

    let scoped = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "Search project".into(),
            cwd: Some("/tmp/a".into()),
            include_archived: false,
            search_owner: String::new(),
        },
    )
    .unwrap();
    assert!(scoped.hits.is_empty());

    let with_archived = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "Search project".into(),
            cwd: Some("/tmp/a".into()),
            include_archived: true,
            search_owner: String::new(),
        },
    )
    .unwrap();
    assert!(with_archived
        .hits
        .iter()
        .any(|hit| hit.session_id == "s1" && hit.kind == "conversation"));

    let other = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "Search project".into(),
            cwd: Some("/tmp/b".into()),
            include_archived: false,
            search_owner: String::new(),
        },
    )
    .unwrap();
    assert!(other.hits.iter().any(|hit| hit.session_id == "s2"));
}

#[test]
fn search_empty_query_is_empty() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.conn.lock().unwrap();
    upsert_session(&conn, &sample("s1", "/tmp/a", "Anything")).unwrap();
    let result = search_sessions(
        &conn,
        &SessionSearchOptions {
            query: "   ".into(),
            cwd: None,
            include_archived: false,
            search_owner: String::new(),
        },
    )
    .unwrap();
    assert!(result.hits.is_empty());
    assert!(!result.truncated);
}

fn blocky(count: usize) -> Value {
    let blocks: Vec<Value> = (0..count)
        .map(|index| {
            json!({
                "id": format!("b{index}"),
                "role": if index % 3 == 0 { "user" } else { "assistant" },
                "text": format!("{} {}", "x".repeat(600), index),
            })
        })
        .collect();
    json!(blocks)
}

/// Faster writes need a restart to still read every committed upsert:
/// five 1200-block sessions, then a fresh `SessionStore::open`. Prints
/// `sqlite-upsert-bench: [ms...]` under `--nocapture`.
#[test]
fn upsert_1200_blocks_survives_a_reload() {
    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-p4-bench-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let path = data_dir.join("kernelcode.db");
    let mut times = Vec::new();
    {
        let store = SessionStore::open(path.clone()).unwrap();
        let conn = store.lock_conn().unwrap();
        for _ in 0..5 {
            let mut session = sample("bench", "/tmp/bench", "Bench");
            session.blocks = blocky(1200);
            let started = Instant::now();
            upsert_session(&conn, &session).unwrap();
            times.push(started.elapsed().as_millis());
        }
    }
    // A `kill -9` between upserts is stronger than this drop: the process
    // dies but the OS page cache keeps the file, so a restart that reads
    // the WAL through `NORMAL` must reach the same bytes.
    let store = SessionStore::open(path.clone()).unwrap();
    let conn = store.lock_conn().unwrap();
    let record = get_session(&conn, "bench").unwrap().expect("still there");
    assert_eq!(record.blocks.as_array().unwrap().len(), 1200);
    println!("sqlite-upsert-bench: {times:?}");
    let _ = std::fs::remove_dir_all(data_dir);

    // One commit per message lands on the real disk (temp_dir can be
    // tmpfs, where fsync costs nothing), so sixty small upserts measure
    // the per-commit cost the session stream actually pays.
    let disk_dir = match std::env::var("HOME") {
        Ok(home) => std::path::PathBuf::from(home),
        Err(_) => std::env::temp_dir(),
    }
    .join("kernelcode-p4-disk-bench");
    let path = disk_dir.join("kernelcode.db");
    let mut commits = Vec::new();
    {
        let store = SessionStore::open(path.clone()).unwrap();
        let conn = store.lock_conn().unwrap();
        for run in 0..60 {
            let mut session = sample("small", "/tmp/bench", &format!("Commit {run}"));
            session.blocks = blocky(10);
            let started = Instant::now();
            upsert_session(&conn, &session).unwrap();
            commits.push(started.elapsed().as_micros());
        }
    }
    let _ = std::fs::remove_dir_all(disk_dir);
    println!("sqlite-small-commit-bench: {commits:?}");
}

/// A real SIGKILL while a child commits, then a fresh open: the clone of
/// this test binary with `KERNELCODE_P4_CHILD=1` performs the upserts, the
/// parent waits for a marker file, sigkills it and reopens the database.
#[test]
fn upserts_survive_a_real_kill_9() {
    if std::env::var("KERNELCODE_P4_CHILD").is_ok() {
        let data_dir = std::env::var("KERNELCODE_P4_CHILD_DIR").unwrap();
        let path = std::path::PathBuf::from(&data_dir).join("kernelcode.db");
        let store = SessionStore::open(path.clone()).unwrap();
        let conn = store.lock_conn().unwrap();
        for run in 0..5 {
            let mut session = sample("kill", "/tmp/kill", "Kill");
            session.blocks = blocky(1200);
            upsert_session(&conn, &session).unwrap();
            std::fs::write(
                std::path::PathBuf::from(&data_dir).join(format!("commit-{run}")),
                b"committed",
            )
            .unwrap();
        }
        // Every commit is marked; die without any cleanup, like a crash.
        // SAFETY: Child-only test branch; no Rust destructors need to run in that process.
        unsafe { libc::exit(137) };
    }

    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-p4-kill-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let commit_marker = data_dir.join("commit-4");
    let path = data_dir.join("kernelcode.db");
    let mut child = std::process::Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "session_store::tests::upserts_survive_a_real_kill_9",
            "--test-threads=1",
            "--nocapture",
        ])
        .env("KERNELCODE_P4_CHILD", "1")
        .env("KERNELCODE_P4_CHILD_DIR", data_dir.clone())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .unwrap();
    let marker = commit_marker.clone();
    let started = Instant::now();
    while !marker.exists() {
        assert!(
            started.elapsed() < Duration::from_secs(60),
            "child never committed"
        );
        thread::sleep(Duration::from_millis(5));
    }
    let pid = child.id();
    // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
    unsafe { libc::kill(pid as i32, libc::SIGKILL) };
    let _ = child.wait();
    let store = SessionStore::open(path.clone()).unwrap();
    let conn = store.lock_conn().unwrap();
    let record = get_session(&conn, "kill").unwrap().expect("after kill -9");
    assert_eq!(record.blocks.as_array().unwrap().len(), 1200);
    let _ = std::fs::remove_dir_all(data_dir);
}

#[test]
fn upsert_rolls_back_the_session_when_worker_indexing_fails() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    conn.authorizer(Some(|context: rusqlite::hooks::AuthContext<'_>| {
        if matches!(
            context.action,
            AuthAction::Insert {
                table_name: "orchestration_workers"
            }
        ) {
            Authorization::Deny
        } else {
            Authorization::Allow
        }
    }))
    .unwrap();

    let mut row = sample("worker-rollback", "/tmp/a", "Worker");
    row.blocks = json!([{
        "id": "u", "role": "user", "text": "hello",
        "orchestrationLeadId": "lead-1"
    }]);
    assert!(upsert_session(&conn, &row).is_err());
    let sessions: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sessions WHERE id = 'worker-rollback'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(sessions, 0, "the session row must roll back with its index");
}

#[test]
fn workspace_snapshot_rows_stay_in_step_on_failure() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    conn.authorizer(Some(|context: rusqlite::hooks::AuthContext<'_>| {
        if matches!(
            context.action,
            AuthAction::Insert {
                table_name: "workspace_snapshot"
            } | AuthAction::Update {
                table_name: "workspace_snapshot",
                ..
            }
        ) {
            Authorization::Deny
        } else {
            Authorization::Allow
        }
    }))
    .unwrap();

    assert!(set_workspace_snapshot(&conn, "main", r#"{"tabs":["new"]}"#).is_err());
    let rows: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM workspace_window_snapshots WHERE label = 'main'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(rows, 0, "the per-window row must roll back too");
}

#[test]
fn migrate_restores_the_sessions_table_when_versions_already_recorded() {
    let data_dir = std::env::temp_dir().join(format!(
        "kernelcode-missing-sessions-table-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&data_dir).unwrap();
    let path = data_dir.join("kernelcode.db");
    {
        // Every version is recorded, but the table those versions describe is
        // gone. Repair must recreate it before any ALTER or index statement.
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE schema_migrations (
               version INTEGER PRIMARY KEY,
               applied_at INTEGER NOT NULL
             );
             INSERT INTO schema_migrations (version, applied_at)
               VALUES (1, 1), (2, 1), (3, 1), (4, 1), (5, 1), (6, 1), (7, 1),
                      (8, 1), (9, 1), (10, 1), (11, 1), (12, 1), (13, 1),
                      (14, 1), (15, 1), (16, 1), (17, 1), (18, 1), (19, 1),
                      (20, 1), (21, 1);",
        )
        .unwrap();
    }
    let store = SessionStore::open(path.clone()).unwrap();
    let conn = store.conn.lock().unwrap();
    let table: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'sessions'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(table, 1);
    upsert_session(&conn, &sample("restored", "/tmp/a", "Restored")).unwrap();
    assert_eq!(list_by_project(&conn, "/tmp/a").unwrap()[0].id, "restored");
    drop(conn);
    drop(store);
    let _ = std::fs::remove_dir_all(data_dir);
}
