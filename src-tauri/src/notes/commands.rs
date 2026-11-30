//! The notes Tauri commands.
//!
//! Each command keeps its original validation and error wording; persistence,
//! agent scoping and image handling live in the sibling modules.

use tauri::{AppHandle, State};

use crate::error::AppResult;
use crate::session_store::{validate_id, SessionStore};

use super::agent::{list_notes_for_agent, read_note_for_agent};
use super::assets::{remove_note_assets, save_note_image_sync, validate_note_asset_path};
use super::model::{AgentNote, AgentNoteDetail, Note, NoteImageAsset, NoteUpsert, BODY_MAX};
use super::storage::{delete_note, get_note, list_notes, upsert_content};

#[tauri::command(async)]
pub(crate) fn notes_list(store: State<'_, SessionStore>) -> AppResult<Vec<Note>> {
    let conn = store.lock_conn()?;
    Ok(list_notes(&conn)?)
}

#[tauri::command(async)]
pub(crate) fn notes_get(store: State<'_, SessionStore>, id: String) -> AppResult<Option<Note>> {
    validate_id(&id, "note")?;
    let conn = store.lock_conn()?;
    Ok(get_note(&conn, &id)?)
}

/// Notes-only agent listing. The caller supplies the current project cwd;
/// projectless notes are included, other projects are not.
#[tauri::command(async)]
pub(crate) fn notes_agent_list(
    store: State<'_, SessionStore>,
    project_cwd: String,
    limit: Option<usize>,
    offset: Option<usize>,
) -> AppResult<Vec<AgentNote>> {
    let conn = store.lock_conn()?;
    Ok(list_notes_for_agent(
        &conn,
        &project_cwd,
        limit.unwrap_or(30),
        offset.unwrap_or(0),
    )?)
}

/// Notes-only agent read with a body cap and no image data.
#[tauri::command(async)]
pub(crate) fn notes_agent_read(
    store: State<'_, SessionStore>,
    project_cwd: String,
    id: String,
) -> AppResult<Option<AgentNoteDetail>> {
    let conn = store.lock_conn()?;
    read_note_for_agent(&conn, &project_cwd, &id)
}

#[tauri::command(async)]
pub(crate) fn notes_upsert(store: State<'_, SessionStore>, note: NoteUpsert) -> AppResult<Note> {
    save_content(store, note, "note", None)
}

pub(crate) fn save_content(
    store: State<'_, SessionStore>,
    note: NoteUpsert,
    kind: &str,
    artifact_kind: Option<&str>,
) -> AppResult<Note> {
    validate_id(&note.id, kind)?;
    if let Some(session_id) = note
        .source_session_id
        .as_deref()
        .filter(|session_id| !session_id.is_empty())
    {
        validate_id(session_id, "session")?;
    }
    if note.body.len() > BODY_MAX {
        return Err("Content is too large".into());
    }
    let conn = store.lock_conn()?;
    Ok(upsert_content(&conn, &note, kind, artifact_kind)?)
}

#[tauri::command(async)]
pub(crate) fn notes_delete(
    app: AppHandle,
    store: State<'_, SessionStore>,
    id: String,
) -> AppResult<()> {
    validate_id(&id, "note")?;
    let conn = store.lock_conn()?;
    delete_note(&conn, &id)?;
    drop(conn);
    // The note deletion is authoritative. A cleanup failure should not leave a
    // successfully deleted note visible in the UI.
    let _ = remove_note_assets(&app, &id);
    Ok(())
}

#[tauri::command]
pub(crate) async fn notes_save_image(
    app: AppHandle,
    note_id: String,
    source_path: String,
) -> AppResult<NoteImageAsset> {
    tauri::async_runtime::spawn_blocking(move || save_note_image_sync(&app, &note_id, &source_path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command(async)]
pub(crate) fn notes_image_path(app: AppHandle, asset: String) -> AppResult<String> {
    let relative = validate_note_asset_path(&asset)?;
    let path = crate::app_paths::data_dir(&app)?.join(relative);
    if !path.is_file() {
        return Err("Note image was not found".into());
    }
    Ok(path.to_string_lossy().into_owned())
}
