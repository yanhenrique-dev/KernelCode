//! Desktop notifications for turns that end or stall while the window is in
//! the background.
//!
//! Uses the freedesktop notification bus, which has no permission model.

use serde::Serialize;
use tauri::AppHandle;

use crate::error::AppResult;

/// Emitted to every window when the user clicks a notification. Payload is
/// the session id; the window that owns that session handles it.
pub use crate::events::NOTIFICATION_CLICK as CLICK_EVENT;

fn handle_click(app: &AppHandle, identifier: &str) {
    use tauri::Emitter;
    if let Some(reminder) = identifier.strip_prefix(crate::reminders::NOTIFICATION_PREFIX) {
        crate::reminders::open_from_notification(app, reminder);
    } else {
        let _ = app.emit(CLICK_EVENT, identifier);
    }
}

/// Kept for the frontend's permission states; the Linux backend only reports
/// `Granted`.
#[allow(
    dead_code,
    reason = "the Linux backend only constructs Granted; the other variants mirror the frontend permission states"
)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Permission {
    /// Never asked, or not yet answered.
    Prompt,
    Granted,
    /// Declined at the prompt, or alerts switched off in System Settings.
    Denied,
    /// No notification backend on this platform.
    Unsupported,
}

/// Rewrite the cached notification icon after an upgrade even before the
/// first banner, so Plasma cannot keep showing the previous artwork.
pub(crate) fn warm_icon_cache(app: &AppHandle) {
    platform::warm_icon_cache(app);
}

#[tauri::command]
pub async fn notification_permission(app: AppHandle) -> Permission {
    platform::permission(&app).await
}

#[tauri::command]
pub async fn request_notification_permission(app: AppHandle) -> Permission {
    platform::request_permission(&app).await
}

/// Resolves only once the platform reports the banner as scheduled. The
/// boolean says whether the server handles the sound hint itself; the frontend
/// plays its own cue when it does not.
#[tauri::command]
pub async fn show_notification(
    app: AppHandle,
    session_id: String,
    title: String,
    subtitle: String,
    body: String,
    sound: bool,
    kind: String,
) -> AppResult<bool> {
    platform::show(&app, &session_id, &title, &subtitle, &body, sound, &kind).await
}

mod platform {
    use std::collections::HashMap;
    use std::path::{Path, PathBuf};
    use std::sync::{Mutex, OnceLock};

    use tauri::AppHandle;

    use super::Permission;
    use crate::desktop_integration::APP_NAME;
    use crate::error::AppResult;

    /// The desktop-entry hint takes the file name without its extension, so
    /// Plasma can append `.desktop` and find the installed entry.
    const DESKTOP_ENTRY: &str = "com.kernelcode";

    /// Banner icons, embedded so every install shape has a file to point at.
    /// Plasma sizes a notification icon from the theme (~22 px); a raw 256 px
    /// file is rendered at its natural size and dwarfs the banner. Ship 64 px
    /// files, which still look sharp on high-DPI screens.
    const ICON_PNG: &[u8] = include_bytes!("../icons/notification-64.png");
    const FINISHED_ICON: &[u8] = include_bytes!("../icons/notification-finished-64.png");
    const INPUT_ICON: &[u8] = include_bytes!("../icons/notification-input-64.png");
    const ERROR_ICON: &[u8] = include_bytes!("../icons/notification-error-64.png");

    /// The banner icon carries the state at a glance; the mark keeps the app's
    /// shape. Unknown kinds keep the neutral icon.
    fn icon_for_kind(kind: &str) -> (&'static str, &'static [u8]) {
        match kind {
            "finished" => ("notification-icon-finished.png", FINISHED_ICON),
            "input" | "approval" | "question" | "reminder" => {
                ("notification-icon-input.png", INPUT_ICON)
            }
            "error" | "failed" => ("notification-icon-error.png", ERROR_ICON),
            _ => ("notification-icon.png", ICON_PNG),
        }
    }

    pub(super) fn warm_icon_cache(app: &AppHandle) {
        for kind in ["", "finished", "input", "error"] {
            let _ = notification_icon(app, kind);
        }
    }

    /// Plasma resolves `app_icon` through the icon theme and the desktop entry.
    /// Neither exists when the AppImage runs from a temporary mount, so the
    /// banner gets a stable file path in the cache instead.
    fn notification_icon(app: &AppHandle, kind: &str) -> Option<PathBuf> {
        use tauri::Manager;
        cache_icon(&app.path().app_cache_dir().ok()?, kind)
    }

    fn cache_icon(dir: &Path, kind: &str) -> Option<PathBuf> {
        let (file_name, bytes) = icon_for_kind(kind);
        std::fs::create_dir_all(dir).ok()?;
        let path = dir.join(file_name);
        if std::fs::read(&path).is_ok_and(|cached| cached == bytes) {
            return Some(path);
        }
        std::fs::write(&path, bytes).ok()?;
        Some(path)
    }

    /// A session has one banner at a time: the last one replaces the previous
    /// entry, and its waiter thread ends when the server confirms the close.
    #[derive(Default)]
    struct ActiveNotifications {
        by_session: HashMap<String, u32>,
    }

    impl ActiveNotifications {
        fn replace(&mut self, session: &str, id: u32) -> Option<u32> {
            self.by_session.insert(session.to_string(), id)
        }

        /// A stale waiter must not forget the banner that replaced it.
        fn remove(&mut self, session: &str, id: u32) {
            if self.by_session.get(session) == Some(&id) {
                self.by_session.remove(session);
            }
        }
    }

    fn active() -> &'static Mutex<ActiveNotifications> {
        static ACTIVE: OnceLock<Mutex<ActiveNotifications>> = OnceLock::new();
        ACTIVE.get_or_init(|| Mutex::new(ActiveNotifications::default()))
    }

    /// Closes a banner by id. The waiter thread of the replaced notification
    /// then returns from `wait_for_action` instead of staying blocked.
    async fn close_notification(id: u32) {
        let Ok(connection) = zbus::Connection::session().await else {
            return;
        };
        let _ = connection
            .call_method(
                Some("org.freedesktop.Notifications"),
                "/org/freedesktop/Notifications",
                Some("org.freedesktop.Notifications"),
                "CloseNotification",
                &(id),
            )
            .await;
    }

    /// Freedesktop categories: an input request waits on the user like a
    /// received message; a finished turn reads as a completed transfer.
    /// The Plasma banner already shows the app name as its header. Repeating
    /// it in the summary made the test and turn banners read
    /// "KernelCode: KernelCode — ...". The frontend always sends `KernelCode`
    /// as the title, so use the subtitle alone in that case.
    fn summary(title: &str, subtitle: &str) -> String {
        let title = title.trim();
        if title.is_empty() || title.eq_ignore_ascii_case(APP_NAME) {
            subtitle.to_string()
        } else {
            format!("{title}: {subtitle}")
        }
    }

    fn category(kind: &str) -> &'static str {
        if kind == "finished" {
            "transfer.complete"
        } else {
            "im.received"
        }
    }

    pub(super) async fn permission(_app: &AppHandle) -> Permission {
        Permission::Granted
    }

    pub(super) async fn request_permission(_app: &AppHandle) -> Permission {
        Permission::Granted
    }

    pub(super) async fn show(
        app: &AppHandle,
        session_id: &str,
        title: &str,
        subtitle: &str,
        body: &str,
        sound: bool,
        kind: &str,
    ) -> AppResult<bool> {
        // An absolute path works even when the icon name is not in the theme.
        let icon = notification_icon(app, kind);
        let icon_text = icon
            .as_ref()
            .map(|path| path.to_string_lossy().into_owned());
        let mut notification = notify_rust::Notification::new();
        notification
            .appname("KernelCode")
            .summary(&summary(title, subtitle))
            // The body is agent output; servers render it as markup.
            .body(&escape_markup(body))
            .icon(icon_text.as_deref().unwrap_or("kernelcode"))
            .hint(notify_rust::Hint::DesktopEntry(DESKTOP_ENTRY.into()))
            .hint(notify_rust::Hint::Category(category(kind).into()))
            // Never critical: the banner must not punch through Do Not Disturb.
            .urgency(notify_rust::Urgency::Normal)
            // Servers only report the click when a "default" action exists.
            .action("default", "Show");
        if sound {
            notification.sound_name("message-new-instant");
        }
        // notify-rust blocks on its own D-Bus call; inside a Tokio worker that
        // nests a runtime and panics, so the send gets its own blocking thread.
        let handle = tokio::task::spawn_blocking(move || notification.show())
            .await
            .map_err(|err| err.to_string())?
            .map_err(|err| err.to_string())?;
        let sound_handled = !sound || server_handles_sound().await;
        let id = handle.id();
        let previous = active()
            .lock()
            .map(|mut active| active.replace(session_id, id))
            .unwrap_or(None);
        if let Some(previous) = previous {
            tauri::async_runtime::spawn(close_notification(previous));
        }
        let click_app = app.clone();
        let click_session = session_id.to_string();
        let session = session_id.to_string();
        // `wait_for_action` blocks until the notification closes. One banner
        // per session keeps that at most one waiter per session.
        std::thread::spawn(move || {
            handle.wait_for_action(|action| {
                if action == "default" {
                    super::handle_click(&click_app, &click_session);
                }
            });
            if let Ok(mut active) = active().lock() {
                active.remove(&session, id);
            }
        });
        Ok(sound_handled)
    }

    /// Whether the notification server handles the `sound` hint itself. A
    /// server that does not advertise it would otherwise swallow the sound and
    /// leave the banner silent. The frontend waits on this before playing its
    /// cue, so a stuck bus must not hold it up.
    async fn server_handles_sound() -> bool {
        let query = async {
            let connection = zbus::Connection::session().await.ok()?;
            let reply = connection
                .call_method(
                    Some("org.freedesktop.Notifications"),
                    "/org/freedesktop/Notifications",
                    Some("org.freedesktop.Notifications"),
                    "GetCapabilities",
                    &(),
                )
                .await
                .ok()?;
            reply.body().deserialize::<Vec<String>>().ok()
        };
        matches!(
            tokio::time::timeout(std::time::Duration::from_millis(500), query).await,
            Ok(Some(capabilities)) if capabilities.iter().any(|item| item == "sound")
        )
    }

    /// The freedesktop spec parses the body as a subset of HTML.
    fn escape_markup(text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        for ch in text.chars() {
            match ch {
                '&' => out.push_str("&amp;"),
                '<' => out.push_str("&lt;"),
                '>' => out.push_str("&gt;"),
                _ => out.push(ch),
            }
        }
        out
    }

    #[cfg(test)]
    mod tests {
        use super::{
            cache_icon, category, escape_markup, icon_for_kind, summary, ActiveNotifications,
            ERROR_ICON, FINISHED_ICON, ICON_PNG, INPUT_ICON,
        };

        #[test]
        fn escapes_markup_in_bodies() {
            assert_eq!(
                escape_markup("<b>x</b> & y"),
                "&lt;b&gt;x&lt;/b&gt; &amp; y"
            );
        }

        #[test]
        fn categories_follow_the_event_kind() {
            assert_eq!(category("finished"), "transfer.complete");
            assert_eq!(category("input"), "im.received");
        }

        #[test]
        fn a_new_banner_replaces_the_previous_one_for_its_session() {
            let mut active = ActiveNotifications::default();
            assert_eq!(active.replace("first", 10), None);
            assert_eq!(active.replace("second", 11), None);
            assert_eq!(active.replace("first", 12), Some(10));
            // The replaced banner's waiter ends later; it must not drop the
            // entry that replaced it.
            active.remove("first", 10);
            assert_eq!(active.by_session.get("first"), Some(&12));
            active.remove("first", 12);
            assert_eq!(active.by_session.get("first"), None);
        }

        #[test]
        fn icon_kinds_map_to_the_right_cached_file_and_bytes() {
            let (finished_name, finished) = icon_for_kind("finished");
            assert_eq!(finished_name, "notification-icon-finished.png");
            assert_eq!(finished, FINISHED_ICON);

            let (input_name, input) = icon_for_kind("input");
            assert_eq!(input_name, "notification-icon-input.png");
            assert_eq!(input, INPUT_ICON);
            for kind in ["approval", "question", "reminder"] {
                assert_eq!(icon_for_kind(kind), (input_name, input), "{kind}");
            }

            let (error_name, error) = icon_for_kind("error");
            assert_eq!(error_name, "notification-icon-error.png");
            assert_eq!(error, ERROR_ICON);
            assert_eq!(icon_for_kind("failed"), (error_name, error));

            let (neutral_name, neutral) = icon_for_kind("test-notification");
            assert_eq!(neutral_name, "notification-icon.png");
            assert_eq!(neutral, ICON_PNG);
            assert_eq!(icon_for_kind("anything-else"), (neutral_name, neutral));
        }

        #[test]
        fn banner_icons_have_distinct_contents() {
            let icons = [ICON_PNG, FINISHED_ICON, INPUT_ICON, ERROR_ICON];
            for (index, left) in icons.iter().enumerate() {
                for right in icons.iter().skip(index + 1) {
                    assert_ne!(left, right, "status icons must differ");
                }
            }
        }

        #[test]
        fn every_banner_icon_is_a_64_pixel_square_rgba_png() {
            const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
            for (label, bytes) in [
                ("neutral", ICON_PNG),
                ("finished", FINISHED_ICON),
                ("input", INPUT_ICON),
                ("error", ERROR_ICON),
            ] {
                assert!(bytes.starts_with(SIGNATURE), "{label} is not a PNG");
                assert_eq!(bytes[25], 6, "{label} is not RGBA");
                let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
                let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
                assert_eq!((width, height), (64, 64), "{label} has the wrong size");
            }
        }

        #[test]
        fn the_icon_cache_stores_the_banner_sized_pngs() {
            let dir = std::env::temp_dir().join(format!(
                "kernelcode-notification-icons-{}",
                uuid::Uuid::new_v4()
            ));
            for kind in ["", "finished", "input", "error", "test-notification"] {
                let path = cache_icon(&dir, kind).expect("cached icon");
                let (file_name, expected) = icon_for_kind(kind);
                assert_eq!(
                    path.file_name().and_then(|name| name.to_str()),
                    Some(file_name)
                );
                let bytes = std::fs::read(&path).unwrap();
                assert_eq!(bytes, expected, "{kind} cached the wrong bytes");
                let width = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
                let height = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
                assert_eq!(
                    (width, height),
                    (64, 64),
                    "{kind} has the wrong cached size"
                );
            }
            // A second banner with the same kind must not rewrite the file.
            let finished = cache_icon(&dir, "finished").unwrap();
            let before = std::fs::read(&finished).unwrap();
            assert_eq!(cache_icon(&dir, "finished").unwrap(), finished);
            assert_eq!(std::fs::read(&finished).unwrap(), before);
            std::fs::remove_dir_all(&dir).unwrap();
        }

        #[test]
        fn summaries_do_not_repeat_the_app_name() {
            // The frontend sends `KernelCode` as the title for test, finished
            // and input notifications alike; the banner header already shows it.
            assert_eq!(
                summary("KernelCode", "Notificação de teste"),
                "Notificação de teste"
            );
            assert_eq!(
                summary("  kernelcode ", "Input requested"),
                "Input requested"
            );
            assert_eq!(summary("", "Turn finished"), "Turn finished");
            assert_eq!(
                summary("Projeto", "Input requested"),
                "Projeto: Input requested"
            );
        }
    }
}
