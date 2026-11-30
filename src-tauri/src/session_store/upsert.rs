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
    let existing: Option<(i64, i64, String, i64, i64, String)> = conn
        .query_row(
            "SELECT created_at, updated_at, blocks_json, archived, pinned, queued_messages_json FROM sessions WHERE id = ?1",
            params![session.id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?)),
        )
        .optional()?;
    let previous_blocks: Option<Value> = existing
        .as_ref()
        .and_then(|(_, _, raw, _, _, _)| serde_json::from_str(raw).ok());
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
    if let (Some(expected), Some((_, actual, raw, _, _, queued))) =
        (session.expected_updated_at, existing.as_ref())
    {
        if *actual != expected && (raw != &blocks_json || queued != &queued_messages_json) {
            return Err(rusqlite::Error::ToSqlConversionFailure(Box::new(
                std::io::Error::other(
                    "Session changed in another window. Reload it before saving.",
                ),
            )));
        }
    }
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

    let created_at = existing
        .as_ref()
        .map(|(value, _, _, _, _, _)| *value)
        .unwrap_or(now);
    let updated_at = match &existing {
        Some((_, prev_updated, _, _, _, prev_queue))
            if previous_blocks.as_ref() == Some(blocks.as_ref())
                && prev_queue == &queued_messages_json =>
        {
            *prev_updated
        }
        _ => now,
    };
    let archived = existing
        .as_ref()
        .map(|(_, _, _, value, _, _)| *value != 0)
        .unwrap_or(false);
    let pinned = existing
        .as_ref()
        .map(|(_, _, _, _, value, _)| *value != 0)
        .unwrap_or(false);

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
