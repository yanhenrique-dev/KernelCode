//! Reminder service state, poll loop and window hand-off.

use std::collections::HashMap;
use std::sync::{mpsc, Mutex};
use std::time::Duration;

use rusqlite::params;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

use crate::error::{AppError, AppResult};
use crate::session_store::{now_millis, validate_id, SessionStore};

use super::model::{DeliveryPreferences, OpenReminder};
use super::storage::{load_preferences, take_due};
use super::{CHANGED, NOTIFICATION_PREFIX, OPEN};

#[derive(Default)]
pub struct ReminderService {
    pub(super) preferences: Mutex<Option<DeliveryPreferences>>,
    pub(super) pending_open: Mutex<Option<OpenReminder>>,
    pub(super) window_sessions: Mutex<HashMap<String, Vec<String>>>,
    /// Wakes the poll loop after a suspend, so an overdue reminder fires now
    /// instead of on the next tick.
    pub(super) wake: Mutex<Option<mpsc::Sender<()>>>,
}

/// A notification can outlive its window. Keep the request until the chosen
/// window has mounted and attached its listeners, then let only that window act.
pub(crate) fn open_from_notification(app: &AppHandle, identifier: &str) {
    let Some((session_id, due_at)) = identifier.rsplit_once(':') else {
        return;
    };
    let Ok(due_at) = due_at.parse::<i64>() else {
        return;
    };
    if validate_id(session_id, "session").is_err() {
        return;
    }
    let _ = queue_open(app, session_id.to_string(), due_at);
}

pub(super) fn queue_open(app: &AppHandle, session_id: String, due_at: i64) -> AppResult<()> {
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let windows = handle.webview_windows();
        let service = handle.state::<ReminderService>();
        let owners = service.window_sessions.lock().ok();
        let owns_session = |window: &&WebviewWindow| {
            owners.as_ref().is_some_and(|owners| {
                owners
                    .get(window.label())
                    .is_some_and(|ids| ids.contains(&session_id))
            })
        };
        let target = windows
            .values()
            .filter(owns_session)
            .find(|window| window.is_focused().unwrap_or(false))
            .or_else(|| {
                windows
                    .values()
                    .filter(owns_session)
                    .min_by_key(|window| window.label())
            })
            .or_else(|| {
                windows
                    .values()
                    .find(|window| window.is_focused().unwrap_or(false))
            })
            .or_else(|| windows.get("main"))
            .or_else(|| windows.values().min_by_key(|window| window.label()));
        let request = OpenReminder {
            session_id,
            due_at,
            window_label: target.map(|window| window.label().to_string()),
        };
        drop(owners);
        if let Ok(mut pending) = service.pending_open.lock() {
            *pending = Some(request);
        }
        if let Some(window) = target {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
            let _ = window.emit(OPEN, ());
        } else {
            let _ = crate::window::open_new_window(&handle);
        }
    })
    .map_err(|error| AppError::from(error.to_string()))
}

/// Checks the due reminders now; used after the machine wakes.
pub(crate) fn wake(app: &AppHandle) {
    if let Ok(wake) = app.state::<ReminderService>().wake.lock() {
        if let Some(wake) = wake.as_ref() {
            let _ = wake.send(());
        }
    }
}

pub(crate) fn init(app: &AppHandle) {
    let restored = app
        .state::<SessionStore>()
        .lock_conn()
        .ok()
        .and_then(|conn| load_preferences(&conn));
    app.manage(ReminderService {
        preferences: Mutex::new(restored),
        ..Default::default()
    });
    let (wake, woken) = mpsc::channel();
    if let Ok(mut slot) = app.state::<ReminderService>().wake.lock() {
        *slot = Some(wake);
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        // The timeout is the ordinary poll; a resume signal cuts it short.
        let _ = woken.recv_timeout(Duration::from_secs(5));
        let preferences = app
            .state::<ReminderService>()
            .preferences
            .lock()
            .ok()
            .and_then(|value| value.clone());
        let Some(preferences) = preferences else {
            continue;
        };
        let store = app.state::<SessionStore>();
        let due = store.lock_conn().and_then(|mut conn| {
            // Resolve project preferences before claiming a reminder, including
            // during launch and immediately after a reminder is scheduled.
            take_due(&mut conn, now_millis(), |reminder| {
                preferences.project_rules.contains_key(&reminder.session_id)
            })
            .map_err(|error| AppError::from(error.to_string()))
        });
        let due = match due {
            Ok(due) => due,
            Err(error) => {
                eprintln!("Could not check reminders: {error}");
                continue;
            }
        };
        if due.is_empty() {
            continue;
        }
        let _ = app.emit(CHANGED, ());
        for reminder in due {
            // A prior platform notification may have blocked while preferences
            // changed. Take a fresh snapshot without holding the lock for delivery.
            let preferences = app
                .state::<ReminderService>()
                .preferences
                .lock()
                .ok()
                .and_then(|value| value.clone());
            let Some(preferences) = preferences else {
                continue;
            };
            if !preferences.allows(&reminder) {
                continue;
            }
            // Cancellation or rescheduling may happen while another banner is
            // being delivered. Do not announce a stale snapshot of the queue.
            let current = store.lock_conn().and_then(|conn| conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM session_reminders WHERE session_id = ?1 AND due_at = ?2 AND fired_at IS NOT NULL)",
                params![reminder.session_id, reminder.due_at], |row| row.get::<_, bool>(0),
            ).map_err(|error| AppError::from(error.to_string()))).unwrap_or(false);
            if !current {
                continue;
            }
            let identifier = format!(
                "{NOTIFICATION_PREFIX}{}:{}",
                reminder.session_id, reminder.due_at
            );
            let _ = tauri::async_runtime::block_on(crate::notifications::show_notification(
                app.clone(),
                identifier,
                "KernelCode".into(),
                reminder.title,
                "Reminder: continue this conversation.".into(),
                preferences.sound,
                "reminder".into(),
            ));
        }
    });
}
