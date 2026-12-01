//! Session detachment journal, recovery and worktree removal with sessions.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::fs::{expand_home, path_to_js};

use super::model::{contains_working_dir, list, session_ids};
use super::removal::{removal_target, remove};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeRemoval {
    pub(super) session_ids: Vec<String>,
    pub(super) project_cwd: String,
}

#[derive(Serialize, Deserialize)]
pub(super) struct SessionBeforeRemoval {
    id: String,
    cwd: String,
    worktree_cwd: Option<String>,
    branch: Option<String>,
    provider_session_id: Option<String>,
    context_used: Option<i64>,
    context_window: Option<i64>,
    context_prompt: Option<i64>,
    context_cached: Option<i64>,
    context_generated: Option<i64>,
    // Journals written before these counters existed must still restore.
    #[serde(default)]
    context_cache_write: Option<i64>,
    #[serde(default)]
    context_reasoning: Option<i64>,
    in_flight_cwd: Option<String>,
    in_flight_sort_index: Option<i64>,
    detached_cwd: String,
}

/// Make sessions safe to reopen *before* touching Git. A small metadata journal
/// lets a failed/interrupted deletion restore their original working context.
pub(super) fn prepare_removal(
    conn: &rusqlite::Connection,
    path: &Path,
    project_cwd: &str,
    ids: &[String],
) -> AppResult<Vec<SessionBeforeRemoval>> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let mut saved = Vec::new();
    for id in ids {
        let mut session = tx
            .query_row(
                "SELECT s.cwd, s.worktree_cwd, s.branch, s.provider_session_id,
                    s.context_used, s.context_window, f.cwd, f.sort_index,
                    s.context_prompt, s.context_cached, s.context_generated,
                    s.context_cache_write, s.context_reasoning
             FROM sessions s LEFT JOIN in_flight_sessions f ON f.session_id = s.id
             WHERE s.id = ?1",
                [id],
                |row| {
                    Ok(SessionBeforeRemoval {
                        id: id.clone(),
                        cwd: row.get(0)?,
                        worktree_cwd: row.get(1)?,
                        branch: row.get(2)?,
                        provider_session_id: row.get(3)?,
                        context_used: row.get(4)?,
                        context_window: row.get(5)?,
                        context_prompt: row.get(8)?,
                        context_cached: row.get(9)?,
                        context_generated: row.get(10)?,
                        context_cache_write: row.get(11)?,
                        context_reasoning: row.get(12)?,
                        in_flight_cwd: row.get(6)?,
                        in_flight_sort_index: row.get(7)?,
                        detached_cwd: String::new(),
                    })
                },
            )
            .map_err(|e| e.to_string())?;
        session.detached_cwd = if contains_working_dir(path, &expand_home(&session.cwd)) {
            project_cwd.to_owned()
        } else {
            session.cwd.clone()
        };
        tx.execute(
            "UPDATE sessions SET worktree_removed = 1,
               worktree_cwd = COALESCE(NULLIF(worktree_cwd, ''), cwd),
               cwd = ?2, branch = NULL, provider_session_id = NULL,
               context_used = NULL, context_window = NULL,
               context_prompt = NULL, context_cached = NULL,
               context_generated = NULL, context_cache_write = NULL,
               context_reasoning = NULL WHERE id = ?1",
            rusqlite::params![id, session.detached_cwd],
        )
        .map_err(|e| e.to_string())?;
        tx.execute("DELETE FROM in_flight_sessions WHERE session_id = ?1", [id])
            .map_err(|e| e.to_string())?;
        saved.push(session);
    }
    tx.execute(
        "INSERT INTO worktree_removals (path, sessions_json) VALUES (?1, ?2)",
        rusqlite::params![
            path_to_js(path),
            serde_json::to_string(&saved).map_err(|e| e.to_string())?
        ],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(saved)
}

fn finish_removal(
    conn: &rusqlite::Connection,
    path: &str,
    restore: &[SessionBeforeRemoval],
) -> AppResult<()> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    for session in restore {
        // A cleanup failure can leave a journal until the next launch. Do not
        // overwrite sessions which the user has since reattached or deleted.
        let changed = tx
            .execute(
                "UPDATE sessions SET cwd = ?2, worktree_cwd = ?3, branch = ?4,
               provider_session_id = ?5, context_used = ?6, context_window = ?7,
               context_prompt = ?8, context_cached = ?9, context_generated = ?10,
               context_cache_write = ?11, context_reasoning = ?12,
               worktree_removed = 0
             WHERE id = ?1 AND worktree_removed = 1 AND cwd = ?13 AND worktree_cwd = ?14",
                rusqlite::params![
                    session.id,
                    session.cwd,
                    session.worktree_cwd,
                    session.branch,
                    session.provider_session_id,
                    session.context_used,
                    session.context_window,
                    session.context_prompt,
                    session.context_cached,
                    session.context_generated,
                    session.context_cache_write,
                    session.context_reasoning,
                    session.detached_cwd,
                    session
                        .worktree_cwd
                        .as_deref()
                        .filter(|cwd| !cwd.is_empty())
                        .unwrap_or(&session.cwd)
                ],
            )
            .map_err(|e| e.to_string())?;
        if changed > 0 {
            if let (Some(cwd), Some(index)) = (&session.in_flight_cwd, session.in_flight_sort_index)
            {
                tx.execute(
                    "INSERT OR REPLACE INTO in_flight_sessions (session_id, cwd, sort_index) VALUES (?1, ?2, ?3)",
                    rusqlite::params![session.id, cwd, index],
                ).map_err(|e| e.to_string())?;
            }
        }
    }
    tx.execute("DELETE FROM worktree_removals WHERE path = ?1", [path])
        .map_err(|e| e.to_string())?;
    tx.commit()
        .map_err(|error| AppError::from(error.to_string()))
}

pub(crate) fn reconcile_removals(conn: &rusqlite::Connection) -> AppResult<()> {
    let pending = conn
        .prepare("SELECT path, sessions_json FROM worktree_removals")
        .map_err(|e| e.to_string())?
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())?;
    for (path, json) in pending {
        // A surviving Git link means removal did not finish. If the link/folder
        // is gone, the already-persisted detached sessions are the final state.
        let restore = if Path::new(&path)
            .join(".git")
            .try_exists()
            .map_err(|e| e.to_string())?
        {
            serde_json::from_str::<Vec<SessionBeforeRemoval>>(&json).map_err(|e| e.to_string())?
        } else {
            Vec::new()
        };
        finish_removal(conn, &path, &restore)?;
    }
    Ok(())
}

pub(super) fn remove_with_sessions(
    conn: &rusqlite::Connection,
    root: &Path,
    path: &Path,
    force: bool,
    keep_sessions: bool,
) -> AppResult<WorktreeRemoval> {
    let tree = removal_target(root, path)?;
    let worktrees = list(root)?;
    let main = worktrees
        .iter()
        .find(|tree| tree.is_main)
        .ok_or("No main working copy found")?;
    let ids = session_ids(conn, path)?;
    if !keep_sessions && !ids.is_empty() {
        return Err("Sessions still use this worktree. Move or delete those sessions first (including archived sessions).".into());
    }
    let saved = prepare_removal(conn, Path::new(&tree.path), &main.path, &ids)?;
    // Use the main copy even if Settings was opened directly on the target.
    if let Err(error) = remove(Path::new(&main.path), path, force) {
        finish_removal(conn, &tree.path, &saved).map_err(|restore| {
            format!("{error}. Sessions remain detached until recovery on restart: {restore}")
        })?;
        return Err(error);
    }
    // Git has succeeded and the sessions are already durably detached. A
    // cleanup failure must not tell the UI to resume them in the deleted path.
    if let Err(error) = finish_removal(conn, &tree.path, &[]) {
        eprintln!("Worktree removed; recovery journal cleanup will retry on restart: {error}");
    }
    Ok(WorktreeRemoval {
        session_ids: ids,
        project_cwd: main.path.clone(),
    })
}
