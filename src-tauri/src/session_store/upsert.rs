//! Session upserts: validation, merge rules and orchestration ownership.

use std::borrow::Cow;

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;
use tauri::State;

use crate::error::AppResult;
use crate::fs::GitInfo;

use super::orchestration::{orchestration_summary, remember_worker_from_blocks, worker_parent};
use super::{
    has_draft_block, has_user_block, now_millis, validate_id, SessionStore, SessionSummary,
    SessionUpsert,
};

fn validate_optional_id(value: Option<&str>, label: &str) -> AppResult<()> {
    match value {
        Some(value) if !value.is_empty() => validate_id(value, label),
        _ => Ok(()),
    }
}

fn conflict(message: &str) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(message)))
}

/// The stored row fields used to decide whether a save changes anything.
/// Keeping them in a struct lets the revision comparison name every persisted
/// field instead of depending on tuple positions.
struct StoredSession {
    created_at: i64,
    updated_at: i64,
    blocks_json: String,
    archived: bool,
    pinned: bool,
    queued_messages_json: String,
    cwd: String,
    harness: String,
    model: String,
    model_settings: String,
    runtime_mode: String,
    title: String,
    provider_session_id: Option<String>,
    branch: Option<String>,
    context_used: Option<i64>,
    context_window: Option<i64>,
    context_prompt: Option<i64>,
    context_cached: Option<i64>,
    context_generated: Option<i64>,
    context_cache_write: Option<i64>,
    context_reasoning: Option<i64>,
    worktree_cwd: Option<String>,
    linked_work_item_json: Option<String>,
    provider_account_id: Option<String>,
    worktree_removed: bool,
    is_draft: bool,
    automation_id: Option<String>,
    queue_status: Option<String>,
    sidebar_hidden: bool,
}

/// Values the current save would persist, normalized exactly like the INSERT.
struct SaveValues<'a> {
    cwd: &'a str,
    harness: &'a str,
    model: &'a str,
    model_settings: &'a str,
    runtime_mode: &'a str,
    title: &'a str,
    provider_session_id: Option<&'a str>,
    branch: Option<&'a str>,
    context_used: Option<i64>,
    context_window: Option<i64>,
    context_prompt: Option<i64>,
    context_cached: Option<i64>,
    context_generated: Option<i64>,
    context_cache_write: Option<i64>,
    context_reasoning: Option<i64>,
    worktree_cwd: Option<&'a str>,
    linked_work_item_json: Option<&'a str>,
    provider_account_id: Option<&'a str>,
    worktree_removed: bool,
    is_draft: bool,
    blocks_empty: bool,
    automation_id: Option<&'a str>,
    queue_status: Option<&'a str>,
    sidebar_hidden: bool,
    queued_messages_json: &'a str,
}

impl StoredSession {
    /// Whether the save leaves every persisted field unchanged. Blocks are
    /// compared separately because they are restored before reaching here.
    fn matches(&self, values: &SaveValues<'_>, blocks_unchanged: bool) -> bool {
        blocks_unchanged
            && self.queued_messages_json == values.queued_messages_json
            && self.cwd == values.cwd
            && self.harness == values.harness
            && self.model == values.model
            && self.model_settings == values.model_settings
            && self.runtime_mode == values.runtime_mode
            && self.title == values.title
            && self.provider_session_id.as_deref() == values.provider_session_id
            && self.branch.as_deref() == values.branch
            && self.context_used == values.context_used
            && self.context_window == values.context_window
            && self.context_prompt == values.context_prompt
            && self.context_cached == values.context_cached
            && self.context_generated == values.context_generated
            && self.context_cache_write == values.context_cache_write
            && self.context_reasoning == values.context_reasoning
            && self.worktree_cwd.as_deref() == values.worktree_cwd
            && self.linked_work_item_json.as_deref() == values.linked_work_item_json
            && self.provider_account_id.as_deref() == values.provider_account_id
            && self.worktree_removed == values.worktree_removed
            // An empty transcript cannot describe the draft marker: the Mono
            // path saves a header without blocks and copies `is_draft` from
            // `mono_blocks` afterwards. Treating that header as "not a draft"
            // would bump `updated_at` on every unchanged Mono save.
            && (values.blocks_empty || self.is_draft == values.is_draft)
            && self.automation_id.as_deref() == values.automation_id
            && self.queue_status.as_deref() == values.queue_status
            && self.sidebar_hidden == values.sidebar_hidden
    }
}

/// The session row and its orchestration-worker index are two separate writes.
/// A failure in the second one used to leave a saved session with no ownership
/// metadata, so reopening it showed a plain chat instead of a worker.
///
/// A savepoint is used instead of `BEGIN` because `mono_transcript` calls
/// `upsert_session_with_git` from inside a transaction it already owns; a plain
/// `BEGIN` there would fail with "cannot start a transaction within a
/// transaction". Savepoints nest safely in both contexts.
struct UpsertSavepoint<'a> {
    conn: &'a Connection,
    committed: bool,
}

impl<'a> UpsertSavepoint<'a> {
    fn begin(conn: &'a Connection) -> rusqlite::Result<Self> {
        conn.execute_batch("SAVEPOINT kc_session_upsert")?;
        Ok(Self {
            conn,
            committed: false,
        })
    }

    fn commit(mut self) -> rusqlite::Result<()> {
        self.conn.execute_batch("RELEASE kc_session_upsert")?;
        self.committed = true;
        Ok(())
    }
}

impl Drop for UpsertSavepoint<'_> {
    fn drop(&mut self) {
        if self.committed {
            return;
        }
        // Best effort only: a destructor cannot report an error. Leaving the
        // savepoint open would poison the shared connection for later commands.
        let _ = self.conn.execute_batch(
            "ROLLBACK TO SAVEPOINT kc_session_upsert; RELEASE SAVEPOINT kc_session_upsert;",
        );
    }
}

#[tauri::command(async)]
pub fn session_upsert(
    store: State<'_, SessionStore>,
    session: SessionUpsert,
) -> AppResult<SessionSummary> {
    validate_id(&session.id, "session")?;
    if session.cwd.trim().is_empty() {
        return Err("cwd is required".into());
    }
    validate_optional_id(session.provider_session_id.as_deref(), "provider session")?;
    validate_optional_id(session.provider_account_id.as_deref(), "provider account")?;
    validate_optional_id(session.automation_id.as_deref(), "automation")?;
    if !session.model_settings.is_object() {
        return Err("modelSettings must be an object".into());
    }
    if !session.blocks.is_array() {
        return Err("blocks must be an array".into());
    }

    session_upsert_with_git_provider(&store, &session, git_info_for_session)
}

/// Computes the Git label before taking the store lock: `git_info_for` can
/// spawn up to three subprocesses, and doing that under the write mutex stalls
/// every other session operation.
fn session_upsert_with_git_provider(
    store: &SessionStore,
    session: &SessionUpsert,
    compute_git: impl FnOnce(&SessionUpsert) -> GitInfo,
) -> AppResult<SessionSummary> {
    let git = compute_git(session);
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    upsert_session_with_git(&conn, session, git).map_err(|e| e.to_string().into())
}

pub(crate) fn git_info_for_session(session: &SessionUpsert) -> GitInfo {
    crate::fs::git_info_for(&crate::fs::expand_home(
        session
            .worktree_cwd
            .as_deref()
            .filter(|cwd| !cwd.is_empty())
            .unwrap_or(&session.cwd),
    ))
}

#[cfg(test)]
pub(crate) fn upsert_session(
    conn: &Connection,
    session: &SessionUpsert,
) -> rusqlite::Result<SessionSummary> {
    let git = git_info_for_session(session);
    upsert_session_with_git(conn, session, git)
}

pub(crate) fn upsert_session_with_git(
    conn: &Connection,
    session: &SessionUpsert,
    git: GitInfo,
) -> rusqlite::Result<SessionSummary> {
    let now = now_millis();
    let model_settings = serde_json::to_string(&session.model_settings)
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    let existing: Option<StoredSession> = conn
        .query_row(
            "SELECT created_at, updated_at, blocks_json, archived, pinned,
                    queued_messages_json, cwd, harness, model, model_settings,
                    runtime_mode, title, provider_session_id, branch,
                    context_used, context_window, context_prompt, context_cached,
                    context_generated, context_cache_write, context_reasoning,
                    worktree_cwd, linked_work_item_json, provider_account_id,
                    worktree_removed, is_draft, automation_id, queue_status,
                    sidebar_hidden
             FROM sessions
             WHERE id = ?1",
            params![session.id],
            |row| {
                Ok(StoredSession {
                    created_at: row.get("created_at")?,
                    updated_at: row.get("updated_at")?,
                    blocks_json: row.get("blocks_json")?,
                    archived: row.get::<_, i64>("archived")? != 0,
                    pinned: row.get::<_, i64>("pinned")? != 0,
                    queued_messages_json: row.get("queued_messages_json")?,
                    cwd: row.get("cwd")?,
                    harness: row.get("harness")?,
                    model: row.get("model")?,
                    model_settings: row.get("model_settings")?,
                    runtime_mode: row.get("runtime_mode")?,
                    title: row.get("title")?,
                    provider_session_id: row.get("provider_session_id")?,
                    branch: row.get("branch")?,
                    context_used: row.get("context_used")?,
                    context_window: row.get("context_window")?,
                    context_prompt: row.get("context_prompt")?,
                    context_cached: row.get("context_cached")?,
                    context_generated: row.get("context_generated")?,
                    context_cache_write: row.get("context_cache_write")?,
                    context_reasoning: row.get("context_reasoning")?,
                    worktree_cwd: row.get("worktree_cwd")?,
                    linked_work_item_json: row.get("linked_work_item_json")?,
                    provider_account_id: row.get("provider_account_id")?,
                    worktree_removed: row.get::<_, i64>("worktree_removed")? != 0,
                    is_draft: row.get::<_, i64>("is_draft")? != 0,
                    automation_id: row.get("automation_id")?,
                    queue_status: row.get("queue_status")?,
                    sidebar_hidden: row.get::<_, i64>("sidebar_hidden")? != 0,
                })
            },
        )
        .optional()?;
    let previous_blocks: Option<Value> = existing
        .as_ref()
        .and_then(|stored| serde_json::from_str(&stored.blocks_json).ok());
    let blocks = crate::artifacts::retain_existing_cards(conn, &session.blocks)?;
    // Loaded transcripts omit large tool output; never let a save erase it.
    let blocks = match &previous_blocks {
        Some(previous) => match crate::tool_detail::restore_details(previous, &blocks) {
            Cow::Owned(restored) => Cow::Owned(restored),
            Cow::Borrowed(_) => blocks,
        },
        None => blocks,
    };
    let blocks_json = serde_json::to_string(blocks.as_ref())
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    let search_text = crate::mono_transcript::session_search_text(&session.title, blocks.as_ref());
    let queued_messages_json = serde_json::to_string(&session.queued_messages)
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    let linked_work_item_json = session
        .linked_work_item
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
    let automation_id = session
        .automation_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let provider_session_id = session
        .provider_session_id
        .as_ref()
        .map(|value| value.trim())
        .filter(|value| !value.is_empty());
    let provider_account_id = session
        .provider_account_id
        .as_ref()
        .map(|value| value.trim())
        .filter(|value| !value.is_empty());
    let branch = if session.worktree_removed {
        None
    } else {
        git.branch
            .as_deref()
            .filter(|value| !value.is_empty())
            .or_else(|| {
                session
                    .branch
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
            })
    };
    let worktree_cwd = session
        .worktree_cwd
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());

    let has_user_message = has_user_block(&session.blocks);
    let is_draft = has_draft_block(&session.blocks);

    // A save that carries a revision is only valid against exactly that
    // revision. Any other value means another window wrote first, even when
    // the incoming transcript looks identical. A missing row is a deletion,
    // not permission to recreate it; only new sessions omit the revision.
    match (session.expected_updated_at, existing.as_ref()) {
        (Some(expected), Some(stored)) if stored.updated_at != expected => {
            return Err(conflict(
                "Session changed in another window. Reload it before saving.",
            ));
        }
        (Some(_), None) => {
            return Err(conflict(
                "Session was deleted in another window. Reload the session list before saving.",
            ));
        }
        _ => {}
    }

    let values = SaveValues {
        cwd: &session.cwd,
        harness: &session.harness,
        model: &session.model,
        model_settings: &model_settings,
        runtime_mode: &session.runtime_mode,
        title: &session.title,
        provider_session_id,
        branch,
        context_used: session.context_used,
        context_window: session.context_window,
        context_prompt: session.context_prompt,
        context_cached: session.context_cached,
        context_generated: session.context_generated,
        context_cache_write: session.context_cache_write,
        context_reasoning: session.context_reasoning,
        worktree_cwd,
        linked_work_item_json: linked_work_item_json.as_deref(),
        provider_account_id,
        worktree_removed: session.worktree_removed,
        is_draft,
        blocks_empty: blocks
            .as_ref()
            .as_array()
            .is_some_and(|blocks| blocks.is_empty()),
        automation_id,
        queue_status: session.queue_status.as_deref(),
        sidebar_hidden: session.sidebar_hidden,
        queued_messages_json: &queued_messages_json,
    };
    let blocks_unchanged = previous_blocks.as_ref() == Some(blocks.as_ref());
    let created_at = existing.as_ref().map_or(now, |stored| stored.created_at);
    let updated_at = match &existing {
        Some(stored) if stored.matches(&values, blocks_unchanged) => stored.updated_at,
        _ => now,
    };
    let archived = existing.as_ref().is_some_and(|stored| stored.archived);
    let pinned = existing.as_ref().is_some_and(|stored| stored.pinned);

    let savepoint = UpsertSavepoint::begin(conn)?;
    conn.execute(
        "INSERT INTO sessions (
           id, cwd, harness, model, model_settings, runtime_mode, title,
           provider_session_id, blocks_json, created_at, updated_at, branch,
           context_used, context_window, context_prompt, context_cached,
           context_generated, context_cache_write, context_reasoning,
           worktree_cwd, has_user_message,
           linked_work_item_json, provider_account_id, worktree_removed, is_draft,
           automation_id, queued_messages_json, queue_status, sidebar_hidden,
           search_text
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27, ?28, ?29, ?30)
         ON CONFLICT(id) DO UPDATE SET
           cwd = excluded.cwd,
           harness = excluded.harness,
           model = excluded.model,
           model_settings = excluded.model_settings,
           runtime_mode = excluded.runtime_mode,
           title = excluded.title,
           provider_session_id = excluded.provider_session_id,
           blocks_json = excluded.blocks_json,
           updated_at = excluded.updated_at,
           branch = excluded.branch,
           context_used = excluded.context_used,
           context_window = excluded.context_window,
           context_prompt = excluded.context_prompt,
           context_cached = excluded.context_cached,
           context_generated = excluded.context_generated,
           context_cache_write = excluded.context_cache_write,
           context_reasoning = excluded.context_reasoning,
           worktree_cwd = excluded.worktree_cwd,
           has_user_message = excluded.has_user_message,
           linked_work_item_json = excluded.linked_work_item_json,
           provider_account_id = excluded.provider_account_id,
           worktree_removed = excluded.worktree_removed,
           is_draft = excluded.is_draft,
           automation_id = excluded.automation_id,
           queued_messages_json = excluded.queued_messages_json,
           queue_status = excluded.queue_status,
           sidebar_hidden = excluded.sidebar_hidden,
           search_text = excluded.search_text",
        params![
            session.id,
            session.cwd,
            session.harness,
            session.model,
            model_settings,
            session.runtime_mode,
            session.title,
            provider_session_id,
            blocks_json,
            created_at,
            updated_at,
            branch,
            session.context_used,
            session.context_window,
            session.context_prompt,
            session.context_cached,
            session.context_generated,
            session.context_cache_write,
            session.context_reasoning,
            worktree_cwd,
            i64::from(has_user_message),
            linked_work_item_json,
            provider_account_id,
            i64::from(session.worktree_removed),
            i64::from(is_draft),
            automation_id,
            queued_messages_json,
            session.queue_status,
            i64::from(session.sidebar_hidden),
            search_text,
        ],
    )?;

    remember_worker_from_blocks(conn, &session.id, &session.blocks)?;
    let summary = SessionSummary {
        sidebar_hidden: session.sidebar_hidden,
        id: session.id.clone(),
        orchestration_lead_id: worker_parent(conn, &session.id)?,
        orchestration: orchestration_summary(conn, &session.id)?,
        cwd: session.cwd.clone(),
        harness: session.harness.clone(),
        model: session.model.clone(),
        runtime_mode: session.runtime_mode.clone(),
        title: session.title.clone(),
        provider_session_id: provider_session_id.map(str::to_owned),
        branch: branch.map(str::to_owned),
        worktree_cwd: worktree_cwd.map(str::to_owned),
        worktree_removed: session.worktree_removed,
        repo: git.repo,
        additions: 0,
        deletions: 0,
        created_at,
        updated_at,
        archived,
        pinned,
        draft: is_draft,
        linked_work_item: session.linked_work_item.clone(),
        automation_id: automation_id.map(str::to_owned),
    };
    savepoint.commit()?;
    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::{mpsc, Arc};
    use std::time::Duration;

    fn session() -> SessionUpsert {
        serde_json::from_value(json!({
            "id": "lock-order",
            "cwd": "/tmp/lock-order",
            "harness": "opencode",
            "model": "model",
            "modelSettings": {},
            "runtimeMode": "default",
            "title": "Lock order",
            "blocks": []
        }))
        .unwrap()
    }

    #[test]
    fn computes_git_before_locking_the_session_store() {
        let store = Arc::new(SessionStore::open_in_memory().unwrap());
        let candidate = session();
        let (started_tx, started_rx) = mpsc::channel();
        let worker = {
            let store = Arc::clone(&store);
            let candidate = candidate.clone();
            std::thread::spawn(move || {
                session_upsert_with_git_provider(&store, &candidate, |_| {
                    started_tx.send(()).unwrap();
                    std::thread::sleep(Duration::from_millis(250));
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
}
