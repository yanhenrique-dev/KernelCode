//! The reminders Tauri commands.
//!
//! Each command keeps its original validation and error wording; persistence,
//! runtime state and the window hand-off live in the sibling modules.

use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use crate::error::AppResult;
use crate::session_store::{now_millis, validate_id, SessionStore};

use super::model::{DeliveryPreferences, OpenReminder, Reminder};
use super::runtime::{queue_open, ReminderService};
use super::storage::{clear, list, save_preferences, set};
use super::CHANGED;

#[tauri::command(async)]
pub fn reminder_list(store: State<'_, SessionStore>) -> AppResult<Vec<Reminder>> {
    let conn = store.lock_conn()?;
    Ok(list(&conn)?)
}

#[tauri::command(async)]
pub fn reminder_set(
    app: AppHandle,
    store: State<'_, SessionStore>,
    session_ids: Vec<String>,
    due_at: i64,
) -> AppResult<()> {
    let mut conn = store.lock_conn()?;
    set(&mut conn, &session_ids, due_at, now_millis())?;
    drop(conn);
    let _ = app.emit(CHANGED, ());
    Ok(())
}

#[tauri::command(async)]
pub fn reminder_clear(
    app: AppHandle,
    store: State<'_, SessionStore>,
    session_ids: Vec<String>,
    expected_due_at: Option<i64>,
) -> AppResult<()> {
    let mut conn = store.lock_conn()?;
    clear(&mut conn, &session_ids, expected_due_at)?;
    drop(conn);
    let _ = app.emit(CHANGED, ());
    Ok(())
}

#[tauri::command]
pub fn reminder_configure(
    store: State<'_, SessionStore>,
    service: State<'_, ReminderService>,
    preferences: DeliveryPreferences,
) -> AppResult<()> {
    save_preferences(&mut *store.lock_conn()?, &preferences)?;
    *service
        .preferences
        .lock()
        .map_err(|error| error.to_string())? = Some(preferences);
    Ok(())
}

#[tauri::command]
pub fn reminder_register_window(
    window: WebviewWindow,
    service: State<'_, ReminderService>,
    session_ids: Vec<String>,
) -> AppResult<()> {
    service
        .window_sessions
        .lock()
        .map_err(|error| error.to_string())?
        .insert(window.label().to_string(), session_ids);
    Ok(())
}

#[tauri::command]
pub fn reminder_open(app: AppHandle, session_id: String, due_at: i64) -> AppResult<()> {
    validate_id(&session_id, "session")?;
    queue_open(&app, session_id, due_at)
}

#[tauri::command]
pub fn reminder_take_open(
    app: AppHandle,
    window: WebviewWindow,
    service: State<'_, ReminderService>,
) -> AppResult<Option<OpenReminder>> {
    let mut pending = service
        .pending_open
        .lock()
        .map_err(|error| error.to_string())?;
    if pending.as_ref().is_some_and(|request| {
        request
            .window_label
            .as_deref()
            .is_none_or(|label| label == window.label() || app.get_webview_window(label).is_none())
    }) {
        return Ok(pending.take());
    }
    Ok(None)
}
