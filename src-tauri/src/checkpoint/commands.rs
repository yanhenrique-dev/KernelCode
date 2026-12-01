//! Tauri checkpoint commands. Each entry point validates its ids and moves the
//! blocking store work onto the runtime's blocking pool.

use tauri::State;

use crate::error::{AppError, AppResult};

use super::model::{CheckpointApplyResult, CheckpointFileDiff, CheckpointStatus};
use super::store::CheckpointStore;
use super::util::{validate_id, MAX_SNAPSHOT_FILES};

#[tauri::command]
pub async fn session_checkpoint_begin_turn(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    turn_id: String,
    edited_paths: Option<Vec<String>>,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    validate_id(&turn_id, "turn")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| {
            if let Some(paths) = &edited_paths {
                store.capture_turn_paths(&session_id, &cwd, paths)?;
            }
            store.begin_turn(&session_id, &cwd, &turn_id)
        })
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_finish_turn(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    turn_id: String,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    validate_id(&turn_id, "turn")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.finish_turn(&session_id, &cwd, &turn_id))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_ensure(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.ensure(&session_id, &cwd))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_prepare(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    paths: Vec<String>,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    if paths.len() > MAX_SNAPSHOT_FILES {
        return Err("Too many paths".into());
    }
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.prepare(&session_id, &cwd, &paths))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_capture(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    paths: Vec<String>,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    if paths.len() > MAX_SNAPSHOT_FILES {
        return Err("Too many paths".into());
    }
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.capture(&session_id, &cwd, &paths))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_status(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    edited_paths: Option<Vec<String>>,
) -> AppResult<CheckpointStatus> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| {
            if let Some(paths) = &edited_paths {
                store.recover_orphaned_turn(&session_id, &cwd, paths)?;
            }
            store.status(&session_id, &cwd)
        })
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_apply(
    store: State<'_, CheckpointStore>,
    session_id: String,
    from_cwd: String,
    to_cwd: String,
) -> AppResult<CheckpointApplyResult> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.apply(&session_id, &from_cwd, &to_cwd))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_cleanup_safe(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
) -> AppResult<bool> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.cleanup_safe(&session_id, &cwd))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_forget(
    store: State<'_, CheckpointStore>,
    session_id: String,
) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || store.exclusive(|store| store.forget(&session_id)))
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_file_diff(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    relative: String,
) -> AppResult<CheckpointFileDiff> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    crate::background_work::read(move || {
        store.exclusive(|store| store.file_diff(&session_id, &cwd, &relative))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_undo(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    relative: Option<String>,
) -> AppResult<CheckpointStatus> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.undo(&session_id, &cwd, relative.as_deref()))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
pub async fn session_checkpoint_keep(
    store: State<'_, CheckpointStore>,
    session_id: String,
    cwd: String,
    relative: Option<String>,
) -> AppResult<CheckpointStatus> {
    validate_id(&session_id, "session")?;
    let store = store.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        store.exclusive(|store| store.keep(&session_id, &cwd, relative.as_deref()))
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}
