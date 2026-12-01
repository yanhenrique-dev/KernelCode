//! Session records: listing, reads, deletion and sidebar mutations.

use std::collections::HashSet;

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::error::{AppError, AppResult};
use crate::fs::GitInfo;

use super::orchestration::{index_orchestration, orchestration_summary, worker_parent};
use super::{nonempty, optional_json, validate_id, SessionRecord, SessionStore, SessionSummary};

fn generated_image_paths(blocks: &Value) -> Vec<String> {
    blocks
        .as_array()
        .into_iter()
        .flatten()
        .filter(|block| block.get("role").and_then(Value::as_str) == Some("image"))
        .filter_map(|block| {
            block
                .get("image")
                .and_then(|image| image.get("path"))
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .collect()
}

pub(super) fn git_info_for_cwd(cwd: &str) -> GitInfo {
    crate::fs::git_info_for(&crate::fs::expand_home(cwd))
}

#[tauri::command(async)]
pub fn session_list_by_project(
    store: State<'_, SessionStore>,
    cwd: String,
) -> AppResult<Vec<SessionSummary>> {
    if cwd.trim().is_empty() {
        return Err("cwd is required".into());
    }
    session_list_by_project_with_git_provider(&store, &cwd, git_info_for_cwd)
}

/// Computes the Git label before taking the store lock: `git_info_for` can
/// spawn up to three subprocesses, and doing that under the store mutex stalls
/// every autosave and session write while a slow or remote filesystem answers.
pub(super) fn session_list_by_project_with_git_provider(
    store: &SessionStore,
    cwd: &str,
    compute_git: impl FnOnce(&str) -> GitInfo,
) -> AppResult<Vec<SessionSummary>> {
    let git = compute_git(cwd);
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    list_by_project_with_git(&conn, cwd, git)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

#[tauri::command(async)]
pub fn session_rebase_project(
    store: State<'_, SessionStore>,
    from_cwd: String,
    to_cwd: String,
) -> AppResult<()> {
    if from_cwd.trim().is_empty() || to_cwd.trim().is_empty() {
        return Err("project paths are required".into());
    }
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    rebase_project(&conn, &from_cwd, &to_cwd)
        .map_err(|error| error.to_string())
        .map_err(AppError::from)
}

pub(super) fn rebase_project(
    conn: &Connection,
    from_cwd: &str,
    to_cwd: &str,
) -> rusqlite::Result<()> {
    // Both tables carry an absolute project path. Leaving the quit snapshot on
    // the old path made a crash during the rename restore sessions from a
    // directory that no longer exists.
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE sessions SET cwd = ?2 WHERE cwd = ?1",
        params![from_cwd, to_cwd],
    )?;
    tx.execute(
        "UPDATE in_flight_sessions SET cwd = ?2 WHERE cwd = ?1",
        params![from_cwd, to_cwd],
    )?;
    tx.commit()
}

#[tauri::command(async)]
pub fn session_list_linked(store: State<'_, SessionStore>) -> AppResult<Vec<SessionSummary>> {
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    list_linked(&conn)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

#[tauri::command(async)]
pub fn session_get(
    store: State<'_, SessionStore>,
    session_id: String,
) -> AppResult<Option<SessionRecord>> {
    validate_id(&session_id, "session")?;
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    let mut record = get_session(&conn, &session_id).map_err(|e| e.to_string())?;
    if let Some(record) = record.as_mut() {
        if let Some(page) =
            crate::mono_transcript::indexed_page(&conn, &session_id).map_err(|e| e.to_string())?
        {
            record.blocks = Value::Array(page.blocks);
            record.mono_transcript = Some(json!({
                "before": page.before,
                "firstBlockId": page.first_block_id,
            }));
        }
        crate::tool_detail::omit_large_details(&mut record.blocks);
    }
    Ok(record)
}

/// Output the transcript omitted on load, fetched when its row is expanded.
#[tauri::command(async)]
pub fn session_tool_detail(
    store: State<'_, SessionStore>,
    session_id: String,
    block_id: String,
    step_id: Option<String>,
) -> AppResult<Option<String>> {
    validate_id(&session_id, "session")?;
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    crate::tool_detail::stored_detail(&conn, &session_id, &block_id, step_id.as_deref())
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

/// Images a session may delete: only those referenced by its own persisted
/// transcript. The caller list arrives over IPC and may be stale or point at
/// another session's files, so it is filtered instead of trusted.
pub(super) fn session_image_paths_for_delete(
    conn: &Connection,
    session_id: &str,
    record: Option<&SessionRecord>,
    caller_paths: &[String],
) -> AppResult<Vec<String>> {
    let mut allowed: HashSet<String> = record
        .map(|record| generated_image_paths(&record.blocks))
        .unwrap_or_default()
        .into_iter()
        .collect();
    allowed.extend(
        crate::mono_transcript::generated_image_paths(conn, session_id)
            .map_err(|e| e.to_string())?,
    );
    let ignored = caller_paths
        .iter()
        .filter(|path| !allowed.contains(*path))
        .count();
    if ignored > 0 {
        // The paths may belong to another session, so only the count is logged.
        eprintln!(
            "Ignoring {ignored} generated image path(s) not referenced by session {session_id}"
        );
    }
    let mut paths: Vec<String> = allowed.into_iter().collect();
    paths.sort_unstable();
    Ok(paths)
}

#[tauri::command(async)]
pub fn session_delete(
    app: AppHandle,
    store: State<'_, SessionStore>,
    session_id: String,
    image_paths: Vec<String>,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    // Reading the stored transcript is what discovers images that the caller
    // did not know about. Swallowing a read error here deleted the session
    // row while leaving those files behind forever, so fail closed instead.
    let record = get_session(&conn, &session_id).map_err(|e| e.to_string())?;
    let image_paths =
        session_image_paths_for_delete(&conn, &session_id, record.as_ref(), &image_paths)?;
    delete_session(&conn, &session_id).map_err(|e| e.to_string())?;
    drop(conn);
    if let Some(checkpoints) = app.try_state::<crate::checkpoint::CheckpointStore>() {
        let checkpoints = checkpoints.inner().clone();
        let session = session_id.clone();
        tauri::async_runtime::spawn_blocking(move || {
            if let Err(error) = checkpoints.forget_session(&session) {
                eprintln!("Checkpoint cleanup for {session} failed: {error}");
            }
        });
    }
    if !image_paths.is_empty() {
        if let Err(error) = crate::fs::delete_generated_images_sync(&app, &image_paths) {
            eprintln!("Generated image cleanup will need a retry: {error}");
        }
    }
    let _ = app.emit(crate::reminders::CHANGED, ());
    Ok(())
}

#[tauri::command(async)]
pub fn session_set_archived(
    store: State<'_, SessionStore>,
    session_id: String,
    archived: bool,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    set_archived(&conn, &session_id, archived)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

#[tauri::command(async)]
pub fn session_set_pinned(
    store: State<'_, SessionStore>,
    session_id: String,
    pinned: bool,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    set_pinned(&conn, &session_id, pinned)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

#[tauri::command(async)]
pub fn session_set_linked_work_item(
    store: State<'_, SessionStore>,
    session_id: String,
    linked_work_item: Option<Value>,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    set_linked_work_item(&conn, &session_id, linked_work_item.as_ref())
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

#[cfg(test)]
pub(super) fn list_by_project(
    conn: &Connection,
    cwd: &str,
) -> rusqlite::Result<Vec<SessionSummary>> {
    let git = git_info_for_cwd(cwd);
    list_by_project_with_git(conn, cwd, git)
}

pub(super) fn list_by_project_with_git(
    conn: &Connection,
    cwd: &str,
    git: GitInfo,
) -> rusqlite::Result<Vec<SessionSummary>> {
    let mut statement = conn.prepare(
        "SELECT id, cwd, harness, model, runtime_mode, title, provider_session_id,
                created_at, updated_at, branch, archived, pinned,
                linked_work_item_json,
                (SELECT summary FROM orchestration_sidebar WHERE lead_id = sessions.id), worktree_cwd,
                worktree_removed, is_draft, automation_id, sidebar_hidden
         FROM sessions
         WHERE cwd = ?1
           AND has_user_message = 1
           AND id NOT IN (SELECT id FROM sessions WHERE inbox_ask IS NOT NULL)
           AND id NOT IN (SELECT session_id FROM orchestration_workers)
         ORDER BY updated_at DESC, id ASC",
    )?;
    let rows = statement.query_map(params![cwd], |row| {
        let stored_branch: Option<String> = row.get(9)?;
        let archived: i64 = row.get(10)?;
        let pinned: i64 = row.get(11)?;
        let linked_work_item = optional_json(row.get(12)?);
        Ok(SessionSummary {
            sidebar_hidden: row.get::<_, i64>(18)? != 0,
            id: row.get(0)?,
            orchestration_lead_id: None,
            orchestration: optional_json(row.get(13)?),
            cwd: row.get(1)?,
            harness: row.get(2)?,
            model: row.get(3)?,
            runtime_mode: row.get(4)?,
            title: row.get(5)?,
            provider_session_id: row.get(6)?,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
            branch: if row.get::<_, i64>(15)? != 0 {
                None
            } else {
                nonempty(stored_branch).or_else(|| git.branch.clone())
            },
            worktree_cwd: row.get(14)?,
            worktree_removed: row.get::<_, i64>(15)? != 0,
            repo: git.repo.clone(),
            additions: 0,
            deletions: 0,
            archived: archived != 0,
            pinned: pinned != 0,
            draft: row.get::<_, i64>(16)? != 0,
            linked_work_item,
            automation_id: nonempty(row.get(17)?),
        })
    })?;
    rows.collect()
}

pub(super) fn list_linked(conn: &Connection) -> rusqlite::Result<Vec<SessionSummary>> {
    let mut statement = conn.prepare(
        "SELECT id, cwd, harness, model, runtime_mode, title, provider_session_id,
                created_at, updated_at, branch, archived, pinned,
                linked_work_item_json,
                (SELECT summary FROM orchestration_sidebar WHERE lead_id = sessions.id), worktree_cwd,
                worktree_removed, is_draft, automation_id, sidebar_hidden
         FROM sessions
         WHERE has_user_message = 1
           AND linked_work_item_json IS NOT NULL
           AND id NOT IN (SELECT id FROM sessions WHERE inbox_ask IS NOT NULL)
           AND id NOT IN (SELECT session_id FROM orchestration_workers)
         ORDER BY updated_at DESC, id ASC",
    )?;
    let rows = statement.query_map([], |row| {
        let archived: i64 = row.get(10)?;
        let pinned: i64 = row.get(11)?;
        Ok(SessionSummary {
            sidebar_hidden: row.get::<_, i64>(18)? != 0,
            id: row.get(0)?,
            orchestration_lead_id: None,
            orchestration: optional_json(row.get(13)?),
            cwd: row.get(1)?,
            harness: row.get(2)?,
            model: row.get(3)?,
            runtime_mode: row.get(4)?,
            title: row.get(5)?,
            provider_session_id: row.get(6)?,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
            // Match `list_by_project`: a removed worktree's branch no longer
            // describes the checked-out work and must not surface as current.
            branch: if row.get::<_, i64>(15)? != 0 {
                None
            } else {
                nonempty(row.get(9)?)
            },
            worktree_cwd: row.get(14)?,
            worktree_removed: row.get::<_, i64>(15)? != 0,
            repo: None,
            additions: 0,
            deletions: 0,
            archived: archived != 0,
            pinned: pinned != 0,
            draft: row.get::<_, i64>(16)? != 0,
            linked_work_item: optional_json(row.get(12)?),
            automation_id: nonempty(row.get(17)?),
        })
    })?;
    rows.collect()
}

pub(super) fn delete_session(conn: &Connection, session_id: &str) -> rusqlite::Result<()> {
    let tx = conn.unchecked_transaction()?;
    let parent = worker_parent(&tx, session_id)?;
    // Ownership is also carried in transcripts for older clients. Release
    // that metadata along with the index so reopening a worker stays detached.
    let workers = tx.prepare("SELECT id, blocks_json FROM sessions WHERE id IN (SELECT session_id FROM orchestration_workers WHERE lead_id = ?1)")?
        .query_map([session_id], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (id, raw) in workers {
        let mut blocks: Value = serde_json::from_str(&raw).map_err(|e| {
            rusqlite::Error::FromSqlConversionFailure(0, rusqlite::types::Type::Text, Box::new(e))
        })?;
        if let Some(blocks) = blocks.as_array_mut() {
            for block in blocks {
                if block["orchestrationLeadId"] == session_id {
                    if let Some(block) = block.as_object_mut() {
                        block.remove("orchestrationLeadId");
                    }
                }
            }
        }
        tx.execute(
            "UPDATE sessions SET blocks_json = ?1 WHERE id = ?2",
            params![blocks.to_string(), id],
        )?;
    }
    tx.execute(
        "DELETE FROM orchestration_runs WHERE lead_id = ?1",
        [session_id],
    )?;
    tx.execute(
        "DELETE FROM orchestration_sidebar WHERE lead_id = ?1",
        [session_id],
    )?;
    if let Some(parent) = parent.filter(|id| id != session_id) {
        let raw: Option<String> = tx
            .query_row(
                "SELECT state FROM orchestration_runs WHERE lead_id = ?1",
                [&parent],
                |row| row.get(0),
            )
            .optional()?;
        if let Some(raw) = raw {
            let mut run: Value = serde_json::from_str(&raw).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    0,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })?;
            let mut removed = false;
            if let Some(tasks) = run["tasks"].as_array_mut() {
                let ids: Vec<String> = tasks
                    .iter()
                    .filter(|task| task["sessionId"] == session_id)
                    .filter_map(|task| task["id"].as_str().map(str::to_string))
                    .collect();
                let before = tasks.len();
                tasks.retain(|task| task["sessionId"] != session_id);
                removed = before != tasks.len();
                if removed {
                    for task in tasks {
                        if let Some(deps) = task["dependsOn"].as_array_mut() {
                            deps.retain(|dep| !ids.iter().any(|id| dep == id));
                        }
                        // Removing a prerequisite must not release queued work.
                        // The app stops the run before deleting any current member.
                        if matches!(
                            task["status"].as_str(),
                            Some("queued" | "running" | "cancelling")
                        ) {
                            task["status"] = json!("cancelled");
                            task["accepted"] = json!(false);
                            task["delivered"] = json!(true);
                        }
                    }
                }
            }
            if removed {
                if matches!(run["status"].as_str(), Some("active" | "paused")) {
                    run["status"] = json!("stopped");
                    run["error"] =
                        json!("A worker conversation was deleted. Start a new run to continue.");
                }
                run["requests"] = json!({});
                tx.execute(
                    "UPDATE orchestration_runs SET state = ?1 WHERE lead_id = ?2",
                    params![run.to_string(), parent],
                )?;
                index_orchestration(&tx, &parent, &run)?;
            }
        }
        // Also handle summaries left by an older client without a run record.
        if let Some(mut summary) = orchestration_summary(&tx, &parent)? {
            if let Some(tasks) = summary["tasks"].as_array_mut() {
                tasks.retain(|task| task["sessionId"] != session_id);
            }
            tx.execute(
                "UPDATE orchestration_sidebar SET summary = ?1 WHERE lead_id = ?2",
                params![summary.to_string(), parent],
            )?;
        }
    }
    tx.execute(
        "DELETE FROM orchestration_workers WHERE session_id = ?1 OR lead_id = ?1",
        [session_id],
    )?;
    tx.execute("DELETE FROM sessions WHERE id = ?1", [session_id])?;
    tx.commit()
}

pub(super) fn set_archived(
    conn: &Connection,
    session_id: &str,
    archived: bool,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE sessions SET archived = ?1 WHERE id = ?2",
        params![i64::from(archived), session_id],
    )?;
    Ok(())
}

pub(super) fn set_pinned(
    conn: &Connection,
    session_id: &str,
    pinned: bool,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE sessions SET pinned = ?1 WHERE id = ?2",
        params![i64::from(pinned), session_id],
    )?;
    Ok(())
}

pub(super) fn set_linked_work_item(
    conn: &Connection,
    session_id: &str,
    linked_work_item: Option<&Value>,
) -> rusqlite::Result<()> {
    let linked_work_item_json = linked_work_item
        .map(serde_json::to_string)
        .transpose()
        .map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?;
    conn.execute(
        "UPDATE sessions SET linked_work_item_json = ?1 WHERE id = ?2",
        params![linked_work_item_json, session_id],
    )?;
    Ok(())
}

pub(crate) fn get_session(
    conn: &Connection,
    session_id: &str,
) -> rusqlite::Result<Option<SessionRecord>> {
    get_session_record(conn, session_id, true)
}

pub(crate) fn get_session_metadata(
    conn: &Connection,
    session_id: &str,
) -> rusqlite::Result<Option<SessionRecord>> {
    get_session_record(conn, session_id, false)
}

pub(super) fn get_session_record(
    conn: &Connection,
    session_id: &str,
    with_blocks: bool,
) -> rusqlite::Result<Option<SessionRecord>> {
    let blocks = if with_blocks { "blocks_json" } else { "'[]'" };
    conn.query_row(
        &format!(
            "SELECT id, cwd, harness, model, model_settings, runtime_mode, title,
                provider_session_id, {blocks}, created_at, updated_at,
                context_used, context_window, branch, worktree_cwd,
                linked_work_item_json, provider_account_id, worktree_removed,
                automation_id, queued_messages_json, queue_status, sidebar_hidden,
                context_prompt, context_cached, context_generated,
                context_cache_write, context_reasoning
         FROM sessions
         WHERE id = ?1 AND inbox_ask IS NULL"
        ),
        params![session_id],
        |row| {
            let model_settings_raw: String = row.get(4)?;
            let blocks_raw: String = row.get(8)?;
            let model_settings = serde_json::from_str(&model_settings_raw).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    4,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })?;
            let blocks = serde_json::from_str(&blocks_raw).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    8,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })?;
            Ok(SessionRecord {
                sidebar_hidden: row.get::<_, i64>(21)? != 0,
                id: row.get(0)?,
                orchestration_lead_id: worker_parent(conn, session_id)?,
                cwd: row.get(1)?,
                harness: row.get(2)?,
                model: row.get(3)?,
                model_settings,
                runtime_mode: row.get(5)?,
                title: row.get(6)?,
                provider_session_id: row.get(7)?,
                blocks,
                queued_messages: serde_json::from_str(&row.get::<_, String>(19)?).map_err(|e| {
                    rusqlite::Error::FromSqlConversionFailure(
                        19,
                        rusqlite::types::Type::Text,
                        Box::new(e),
                    )
                })?,
                queue_status: row.get(20)?,
                context_used: row.get(11)?,
                context_window: row.get(12)?,
                context_prompt: row.get(22)?,
                context_cached: row.get(23)?,
                context_generated: row.get(24)?,
                context_cache_write: row.get(25)?,
                context_reasoning: row.get(26)?,
                branch: row.get(13)?,
                worktree_cwd: row.get(14)?,
                worktree_removed: row.get::<_, i64>(17)? != 0,
                linked_work_item: optional_json(row.get(15)?),
                provider_account_id: row.get(16)?,
                automation_id: nonempty(row.get(18)?),
                mono_transcript: None,
                created_at: row.get(9)?,
                updated_at: row.get(10)?,
            })
        },
    )
    .optional()
}
