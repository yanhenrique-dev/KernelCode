//! Shared presence state and the handle managed by Tauri.

use std::sync::{Arc, Condvar, Mutex};

use tauri::AppHandle;

use super::activity::{sanitize_activity, PresenceActivity, PresenceStatus, PresenceUser};
#[cfg(unix)]
use super::worker::run_worker;

pub(super) struct Shared {
    pub(super) activity: Option<PresenceActivity>,
    pub(super) connected: bool,
    pub(super) reason: Option<String>,
    pub(super) user: Option<PresenceUser>,
    pub(super) shutdown: bool,
}

/// Owns the background worker. Managed by Tauri so the thread lives with the
/// app instead of a command call.
pub struct DiscordPresence {
    pub(super) shared: Arc<(Mutex<Shared>, Condvar)>,
}

impl Default for DiscordPresence {
    fn default() -> Self {
        Self {
            shared: Arc::new((
                Mutex::new(Shared {
                    activity: None,
                    connected: false,
                    reason: None,
                    user: None,
                    shutdown: false,
                }),
                Condvar::new(),
            )),
        }
    }
}

impl DiscordPresence {
    /// Start the worker after Tauri is up, so it can emit status events.
    pub(crate) fn init(&self, app: &AppHandle) {
        let worker = Arc::clone(&self.shared);
        let app = app.clone();
        let _ = std::thread::Builder::new()
            .name("discord-presence".into())
            .spawn(move || run_worker(worker, app));
    }

    pub(super) fn set_activity(&self, activity: Option<PresenceActivity>) {
        let (lock, wake) = &*self.shared;
        {
            let mut shared = lock.lock().unwrap_or_else(|error| error.into_inner());
            shared.activity = activity.and_then(sanitize_activity);
            shared.connected = shared.connected && shared.activity.is_some();
            if shared.activity.is_none() {
                shared.reason = None;
            }
        }
        wake.notify_all();
    }

    pub(super) fn status(&self) -> PresenceStatus {
        status_from(&self.shared)
    }
}

pub(super) fn status_from(shared: &Arc<(Mutex<Shared>, Condvar)>) -> PresenceStatus {
    let (lock, _) = &**shared;
    let shared = lock.lock().unwrap_or_else(|error| error.into_inner());
    PresenceStatus {
        enabled: shared.activity.is_some(),
        connected: shared.connected,
        reason: shared.reason.clone(),
        user: shared.user.clone(),
    }
}
