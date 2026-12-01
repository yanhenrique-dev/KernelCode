//! Ephemeral workspace state: the quit snapshot and the workspace snapshot.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, State, WebviewWindow};

use crate::error::{AppError, AppResult};

use super::{now_millis, validate_id, SessionStore};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InFlightSession {
    pub session_id: String,
    pub cwd: String,
}

#[tauri::command(async)]
pub fn session_set_in_flight(
    store: State<'_, SessionStore>,
    window: WebviewWindow,
    sessions: Vec<InFlightSession>,
) -> AppResult<()> {
    for session in &sessions {
        validate_id(&session.session_id, "session")?;
        if session.cwd.trim().is_empty() {
            return Err("cwd is required".into());
        }
    }
    let mut conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    replace_in_flight(&mut conn, window.label(), &sessions)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

/// Read the quit snapshot without clearing it. Vite/dev reloads must not
/// consume the only copy.
#[tauri::command(async)]
pub fn session_list_in_flight(store: State<'_, SessionStore>) -> AppResult<Vec<InFlightSession>> {
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    list_in_flight(&conn)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

/// Read and clear the quit snapshot so a restored window cannot take it twice.
#[tauri::command(async)]
pub fn session_take_in_flight(store: State<'_, SessionStore>) -> AppResult<Vec<InFlightSession>> {
    let mut conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    take_in_flight(&mut conn)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)
}

const WORKSPACE_SNAPSHOT_MAX_BYTES: usize = 2_000_000;

/// Attachment folders for every restored session with a local absolute cwd.
/// Runtime mode does not matter here: the asset protocol must resolve images
/// referenced by restored messages even in a full-access project.
fn attachment_dirs_from_snapshots<'a>(
    snapshots: impl IntoIterator<Item = &'a Value>,
) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    for snapshot in snapshots {
        let Some(sessions) = snapshot.get("sessions").and_then(Value::as_array) else {
            continue;
        };
        for session in sessions {
            let Some(cwd) = session.get("cwd").and_then(Value::as_str).map(str::trim) else {
                continue;
            };
            // Accept POSIX-style absolute paths (also used on Windows for
            // sidecar-supplied paths) and native Windows absolute paths. A
            // relative path must never widen the asset protocol scope.
            if !cwd.starts_with('/') && !Path::new(cwd).is_absolute() {
                continue;
            }
            let cwd = cwd.trim_end_matches('/');
            if cwd.is_empty() {
                continue;
            }
            let dir = Path::new(cwd).join(".kernelcode").join("attachments");
            if !dirs.contains(&dir) {
                dirs.push(dir);
            }
        }
    }
    dirs
}

/// Attachments staged inside a project are rendered through the asset
/// protocol; allow each restored project's folder so a reopened window can
/// still show them.
fn allow_attachment_dirs(app: &AppHandle, snapshots: &[Value]) {
    for dir in attachment_dirs_from_snapshots(snapshots.iter()) {
        if let Err(error) = app.asset_protocol_scope().allow_directory(&dir, true) {
            eprintln!(
                "KernelCode: could not allow restored attachment directory {}: {error}",
                dir.display()
            );
        }
    }
}

/// Per-window snapshots used to scope restored attachments. The persisted
/// workspace row still keeps the last snapshot for boot restoration.
#[derive(Default)]
pub struct WorkspaceSnapshots(Mutex<HashMap<String, Value>>);

#[tauri::command(async)]
pub fn workspace_set_snapshot(
    app: AppHandle,
    window: WebviewWindow,
    store: State<'_, SessionStore>,
    snapshots: State<'_, WorkspaceSnapshots>,
    snapshot: Value,
) -> AppResult<()> {
    if !snapshot.is_object() {
        return Err("workspace snapshot must be an object".into());
    }
    let json = serde_json::to_string(&snapshot).map_err(|e| e.to_string())?;
    if json.len() > WORKSPACE_SNAPSHOT_MAX_BYTES {
        return Err("workspace snapshot is too large".into());
    }
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    set_workspace_snapshot(&conn, window.label(), &json)
        .map_err(|e| e.to_string())
        .map_err(AppError::from)?;
    drop(conn);
    let all = {
        let mut live = snapshots
            .0
            .lock()
            .map_err(|_| "Workspace snapshot state is poisoned")?;
        live.insert(window.label().to_string(), snapshot);
        live.values().cloned().collect::<Vec<_>>()
    };
    allow_attachment_dirs(&app, &all);
    Ok(())
}

/// A window is gone, so its sessions must stop widening attachment scopes.
pub fn forget_window(app: &AppHandle, label: &str) {
    let Some(snapshots) = app.try_state::<WorkspaceSnapshots>() else {
        return;
    };
    let all = {
        let Ok(mut live) = snapshots.0.lock() else {
            return;
        };
        live.remove(label);
        live.values().cloned().collect::<Vec<_>>()
    };
    allow_attachment_dirs(app, &all);
}

#[tauri::command(async)]
pub fn workspace_get_snapshot(
    window: WebviewWindow,
    store: State<'_, SessionStore>,
) -> AppResult<Option<Value>> {
    let conn = store.conn.lock().map_err(|_| "Session store is locked")?;
    let json = get_workspace_snapshot(&conn, window.label()).map_err(|e| e.to_string())?;
    drop(conn);
    match json {
        None => Ok(None),
        Some(raw) => {
            let parsed: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            Ok(Some(parsed))
        }
    }
}

pub(super) fn list_in_flight(conn: &Connection) -> rusqlite::Result<Vec<InFlightSession>> {
    // Each window owns its rows; boot restores the union so a quit cannot lose
    // another window's busy sessions. The same session can be active in more
    // than one window, so keep the first row in restore order and drop the rest.
    let mut statement = conn.prepare(
        "SELECT session_id, cwd FROM in_flight_sessions
         ORDER BY sort_index ASC, session_id ASC, owner ASC",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(InFlightSession {
            session_id: row.get(0)?,
            cwd: row.get(1)?,
        })
    })?;
    let mut seen = HashSet::new();
    let mut sessions = Vec::new();
    for row in rows {
        let session = row?;
        if seen.insert(session.session_id.clone()) {
            sessions.push(session);
        }
    }
    Ok(sessions)
}

pub(super) fn replace_in_flight(
    conn: &mut Connection,
    owner: &str,
    sessions: &[InFlightSession],
) -> rusqlite::Result<()> {
    let tx = conn.transaction()?;
    // Only this window's previous snapshot is stale. Other windows keep their
    // own rows instead of being wiped by whichever save lands last.
    tx.execute(
        "DELETE FROM in_flight_sessions WHERE owner = ?1",
        params![owner],
    )?;
    {
        let mut insert = tx.prepare(
            "INSERT INTO in_flight_sessions (owner, session_id, cwd, sort_index)
             VALUES (?1, ?2, ?3, ?4)",
        )?;
        for (index, session) in sessions.iter().enumerate() {
            let sort_index = i64::try_from(index).map_err(|_| {
                rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::other(
                    "too many in-flight sessions to preserve their order",
                )))
            })?;
            insert.execute(params![owner, session.session_id, session.cwd, sort_index])?;
        }
    }
    tx.commit()?;
    Ok(())
}

pub(super) fn take_in_flight(conn: &mut Connection) -> rusqlite::Result<Vec<InFlightSession>> {
    let tx = conn.transaction()?;
    let sessions = list_in_flight(&tx)?;
    tx.execute("DELETE FROM in_flight_sessions", [])?;
    tx.commit()?;
    Ok(sessions)
}

pub(super) fn set_workspace_snapshot(
    conn: &Connection,
    window: &str,
    json: &str,
) -> rusqlite::Result<()> {
    // The per-window row and the legacy main row mirror the same snapshot.
    // Write both in one transaction: a failure in the second update used to
    // leave the two rows describing different workspaces, so an older build
    // restored a stale layout while the current one showed the new one.
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO workspace_window_snapshots (label, snapshot_json, updated_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT(label) DO UPDATE SET
           snapshot_json = excluded.snapshot_json,
           updated_at = excluded.updated_at",
        params![window, json, now_millis()],
    )?;
    // Keep the legacy single row in step for older builds and for the upgrade
    // path where a main window had not saved under its label yet.
    if window == "main" {
        tx.execute(
            "INSERT INTO workspace_snapshot (id, snapshot_json, updated_at)
             VALUES (1, ?1, ?2)
             ON CONFLICT(id) DO UPDATE SET
               snapshot_json = excluded.snapshot_json,
               updated_at = excluded.updated_at",
            params![json, now_millis()],
        )?;
    }
    tx.commit()
}

pub(super) fn get_workspace_snapshot(
    conn: &Connection,
    window: &str,
) -> rusqlite::Result<Option<String>> {
    let own = conn
        .query_row(
            "SELECT snapshot_json FROM workspace_window_snapshots WHERE label = ?1",
            params![window],
            |row| row.get(0),
        )
        .optional()?;
    if own.is_some() || window != "main" {
        return Ok(own);
    }
    // First run after the per-window table was introduced: migrate the legacy
    // main snapshot on read instead of making the user lose their workspace.
    conn.query_row(
        "SELECT snapshot_json FROM workspace_snapshot WHERE id = 1",
        [],
        |row| row.get(0),
    )
    .optional()
}

/// Secondary windows are ephemeral across app restarts; restoring a stale
/// window-N layout would look like a clone of last run's workspace. The main
/// window keeps its snapshot.
pub fn prune_window_snapshots(app: &AppHandle) {
    let Some(store) = app.try_state::<SessionStore>() else {
        return;
    };
    let Ok(conn) = store.conn.lock() else {
        return;
    };
    if let Err(error) = conn.execute(
        "DELETE FROM workspace_window_snapshots WHERE label <> 'main'",
        [],
    ) {
        eprintln!("KernelCode: could not prune secondary workspace snapshots: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn attachment_scope_covers_every_local_project() {
        let snapshot = json!({
            "sessions": [
                { "cwd": "/repo/a", "runtimeMode": "full-access" },
                { "cwd": "/repo/b", "runtimeMode": "full-access" },
                { "cwd": "/repo/b/", "runtimeMode": "full-access" },
                { "cwd": "~/relative", "runtimeMode": "full-access" },
                { "cwd": "remote://host/repo", "runtimeMode": "full-access" }
            ]
        });
        assert_eq!(
            attachment_dirs_from_snapshots([&snapshot]),
            vec![
                PathBuf::from("/repo/a/.kernelcode/attachments"),
                PathBuf::from("/repo/b/.kernelcode/attachments"),
            ]
        );
    }
}
