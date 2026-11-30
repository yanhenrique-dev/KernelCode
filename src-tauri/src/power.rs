//! logind integration: keep the machine awake during agent turns, and tell the
//! frontend when the machine wakes so it can reconcile what a suspended
//! process missed.
//!
//! logind lives on the system bus. A missing service (no systemd) only costs
//! the resume signal: the inhibitor falls back to the screensaver service on
//! the session bus while a turn is active. The app keeps working either way.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use crate::error::{AppError, AppResult};

/// Emitted after the machine wakes. The frontend resyncs live streams and
/// checks the automation schedule.
pub(crate) use crate::events::SYSTEM_RESUMED as RESUMED_EVENT;

const APP_IDENTIFIER: &str = "com.kernelcode.desktop";
const FILE_NAME: &str = "power.json";
const LOGIND_DESTINATION: &str = "org.freedesktop.login1";
const LOGIND_PATH: &str = "/org/freedesktop/login1";
const LOGIND_INTERFACE: &str = "org.freedesktop.login1.Manager";
/// The portable fallback lives on the session bus, unlike logind.
const SCREENSAVER_DESTINATION: &str = "org.freedesktop.ScreenSaver";
const SCREENSAVER_PATH: &str = "/org/freedesktop/ScreenSaver";
const SCREENSAVER_INTERFACE: &str = "org.freedesktop.ScreenSaver";
/// KDE resolves the inhibitor icon through `<who>.desktop`; keep this in sync
/// with `desktop_integration::APP_NAME`.
const INHIBIT_WHO: &str = "KernelCode";
const INHIBIT_REASON: &str = "An agent turn is running";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PowerPrefs {
    pub prevent_sleep_during_turns: bool,
}

fn settings_path() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"))
        })?;
    Some(base.join(APP_IDENTIFIER).join(FILE_NAME))
}

fn read(path: &Path) -> PowerPrefs {
    crate::settings_file::read_json(path)
}

enum Command {
    /// Recompute whether the inhibitor should be held.
    Refresh,
    /// The machine woke up.
    Resumed,
}

pub struct PowerHost {
    enabled: AtomicBool,
    /// Live turns per window; ids are session ids. A window's list replaces its
    /// previous one, so a finished turn drops out as soon as the UI says so.
    turns: Mutex<HashMap<String, HashSet<String>>>,
    commands: Mutex<Sender<Command>>,
}

impl PowerHost {
    fn new(enabled: bool) -> (Self, Receiver<Command>) {
        let (tx, rx) = mpsc::channel();
        (
            Self {
                enabled: AtomicBool::new(enabled),
                turns: Mutex::new(HashMap::new()),
                commands: Mutex::new(tx),
            },
            rx,
        )
    }

    fn send(&self, command: Command) {
        // A panic elsewhere must not wedge the worker forever: the channel is
        // still usable, and the turn map is replaced wholesale on every call.
        let commands = self
            .commands
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        let _ = commands.send(command);
    }

    fn is_busy(&self) -> bool {
        self.enabled.load(Ordering::SeqCst)
            && self
                .turns
                .lock()
                .unwrap_or_else(|poison| poison.into_inner())
                .values()
                .any(|ids| !ids.is_empty())
    }

    fn set_enabled(&self, enabled: bool) {
        let changed = self.enabled.swap(enabled, Ordering::SeqCst) != enabled;
        if changed {
            self.send(Command::Refresh);
        }
    }

    fn set_turns(&self, window: &str, session_ids: Vec<String>) {
        let ids: HashSet<String> = session_ids.into_iter().collect();
        let changed = {
            let mut turns = self
                .turns
                .lock()
                .unwrap_or_else(|poison| poison.into_inner());
            let previous = turns.get(window);
            if previous == Some(&ids) {
                false
            } else if ids.is_empty() {
                turns.remove(window).is_some()
            } else {
                turns.insert(window.to_string(), ids);
                true
            }
        };
        if changed {
            self.send(Command::Refresh);
        }
    }

    fn forget_window(&self, window: &str) {
        let removed = self
            .turns
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
            .remove(window)
            .is_some();
        if removed {
            self.send(Command::Refresh);
        }
    }
}

/// A sleep inhibitor held for the lifetime of an agent turn.
///
/// logind blocks sleep while its fd is open. `ScreenSaver.Inhibit` returns a
/// cookie instead, so that variant releases it explicitly on drop. Drops run
/// on the dedicated worker thread, never on the async runtime.
enum Inhibitor {
    // The fd is held only for its lifetime; logind releases the lock on drop.
    Logind {
        _fd: zbus::zvariant::OwnedFd,
    },
    ScreenSaver {
        connection: zbus::blocking::Connection,
        cookie: u32,
    },
}

impl Drop for Inhibitor {
    fn drop(&mut self) {
        if let Self::ScreenSaver { connection, cookie } = self {
            let _ = connection.call_method(
                Some(SCREENSAVER_DESTINATION),
                SCREENSAVER_PATH,
                Some(SCREENSAVER_INTERFACE),
                "UnInhibit",
                &(*cookie,),
            );
        }
    }
}

fn logind_proxy(
    connection: &zbus::blocking::Connection,
) -> Result<zbus::blocking::Proxy<'_>, String> {
    zbus::blocking::Proxy::new(
        connection,
        LOGIND_DESTINATION,
        LOGIND_PATH,
        LOGIND_INTERFACE,
    )
    .map_err(|error| error.to_string())
}

/// Takes a logind sleep inhibitor. The returned fd is the lock: logind holds
/// the block until the fd is closed.
fn logind_inhibit() -> AppResult<Inhibitor> {
    let connection = zbus::blocking::Connection::system().map_err(|e| e.to_string())?;
    let proxy = logind_proxy(&connection)?;
    let lock: zbus::zvariant::OwnedFd = proxy
        .call("Inhibit", &("sleep", INHIBIT_WHO, INHIBIT_REASON, "block"))
        .map_err(|e| e.to_string())?;
    Ok(Inhibitor::Logind { _fd: lock })
}

/// Screensaver inhibition is the fallback for sessions without logind. The
/// cookie must be passed back to `UnInhibit` when the turn ends.
fn screensaver_inhibit() -> AppResult<Inhibitor> {
    let connection = zbus::blocking::Connection::session().map_err(|e| e.to_string())?;
    let proxy = zbus::blocking::Proxy::new(
        &connection,
        SCREENSAVER_DESTINATION,
        SCREENSAVER_PATH,
        SCREENSAVER_INTERFACE,
    )
    .map_err(|error| error.to_string())?;
    let cookie: u32 = proxy
        .call("Inhibit", &(INHIBIT_WHO, INHIBIT_REASON))
        .map_err(|e| e.to_string())?;
    Ok(Inhibitor::ScreenSaver { connection, cookie })
}

/// Called only from `refresh` while `prevent_sleep_during_turns` is on and a
/// turn is active; the screensaver fallback inherits the same gate.
fn inhibit() -> AppResult<Inhibitor> {
    logind_inhibit().or_else(|logind_error| {
        screensaver_inhibit().map_err(|screensaver_error| {
            AppError::from(format!(
                "logind: {logind_error}; screensaver fallback: {screensaver_error}"
            ))
        })
    })
}

fn refresh(app: &AppHandle, inhibitor: &mut Option<Inhibitor>, warned: &mut bool) {
    let busy = app
        .try_state::<PowerHost>()
        .map(|host| host.is_busy())
        .unwrap_or(false);
    if busy {
        if inhibitor.is_none() {
            match inhibit() {
                Ok(lock) => {
                    *inhibitor = Some(lock);
                    // A later failure is worth reporting as its own episode.
                    *warned = false;
                }
                Err(error) => {
                    if !*warned {
                        *warned = true;
                        eprintln!("Could not take the sleep inhibitor: {error}");
                    }
                }
            }
        }
    } else {
        *inhibitor = None;
    }
}

fn run(app: AppHandle, commands: Receiver<Command>) {
    let mut inhibitor: Option<Inhibitor> = None;
    let mut warned = false;
    while let Ok(command) = commands.recv() {
        match command {
            Command::Refresh => refresh(&app, &mut inhibitor, &mut warned),
            Command::Resumed => {
                let _ = app.emit(RESUMED_EVENT, ());
                crate::reminders::wake(&app);
                // A forced suspend or a logind restart can invalidate the fd
                // while the turn list still says busy. Take a fresh lock.
                inhibitor = None;
                refresh(&app, &mut inhibitor, &mut warned);
            }
        }
    }
}

/// The signal thread outlives every caller; a missing logind is reported once.
/// logind and the system bus can restart under a long-lived app, so the watch
/// reconnects and re-acquires the inhibitor instead of silently going deaf.
fn watch_sleep(app: AppHandle) {
    let mut warned = false;
    loop {
        if let Err(error) = watch_sleep_once(&app) {
            if !warned {
                warned = true;
                eprintln!("Could not watch logind for sleep: {error}");
            }
        }
        if let Some(host) = app.try_state::<PowerHost>() {
            host.send(Command::Refresh);
        }
        std::thread::sleep(std::time::Duration::from_secs(5));
    }
}

fn watch_sleep_once(app: &AppHandle) -> Result<(), String> {
    let connection = zbus::blocking::Connection::system().map_err(|error| error.to_string())?;
    let proxy = logind_proxy(&connection)?;
    let signals = proxy
        .receive_signal("PrepareForSleep")
        .map_err(|error| error.to_string())?;
    for signal in signals {
        // `true` is about to sleep, `false` is awake again.
        let sleeping: bool = signal.body().deserialize().unwrap_or(true);
        if !sleeping {
            if let Some(host) = app.try_state::<PowerHost>() {
                host.send(Command::Resumed);
            }
        }
    }
    Ok(())
}

pub(crate) fn init(app: &AppHandle) {
    let prefs = settings_path().map(|path| read(&path)).unwrap_or_default();
    let (host, commands) = PowerHost::new(prefs.prevent_sleep_during_turns);
    app.manage(host);
    let worker = app.clone();
    std::thread::spawn(move || run(worker, commands));
    let watcher = app.clone();
    std::thread::spawn(move || watch_sleep(watcher));
}

/// The window is gone, so its turns can no longer finish.
pub(crate) fn window_closed(app: &AppHandle, label: &str) {
    if let Some(host) = app.try_state::<PowerHost>() {
        host.forget_window(label);
    }
}

#[tauri::command]
pub fn power_prefs() -> PowerPrefs {
    settings_path().map(|path| read(&path)).unwrap_or_default()
}

#[tauri::command]
pub fn set_power_prefs(
    host: State<'_, PowerHost>,
    prefs: PowerPrefs,
    expected: PowerPrefs,
) -> AppResult<()> {
    let Some(path) = settings_path() else {
        return Err(AppError::new("No home directory for the power settings."));
    };
    crate::settings_file::write_json_if_unchanged(&path, &expected, &prefs)?;
    host.set_enabled(prefs.prevent_sleep_during_turns);
    Ok(())
}

/// The live turns of the calling window. Replaces the previous list, so the
/// frontend can send its whole busy set on every change.
#[tauri::command]
pub fn set_active_turns(
    window: WebviewWindow,
    host: State<'_, PowerHost>,
    session_ids: Vec<String>,
) {
    host.set_turns(window.label(), session_ids);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn defaults_match_the_frontend_contract() {
        // Mirrors POWER_DEFAULT in src/features/settings/model/power.ts.
        assert!(!PowerPrefs::default().prevent_sleep_during_turns);
    }

    fn tmp_dir(tag: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("kernelcode-power-{tag}-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn defaults_leave_sleep_alone() {
        assert!(!PowerPrefs::default().prevent_sleep_during_turns);
    }

    #[test]
    fn prefs_round_trip_and_unknown_files_fall_back_to_default() {
        let dir = tmp_dir("prefs");
        let path = dir.join(FILE_NAME);
        assert_eq!(read(&path), PowerPrefs::default());
        let prefs = PowerPrefs {
            prevent_sleep_during_turns: true,
        };
        crate::settings_file::write_json_atomic(&path, &prefs).unwrap();
        assert_eq!(read(&path), prefs);
        std::fs::write(&path, "{not json").unwrap();
        assert_eq!(read(&path), PowerPrefs::default());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_turn_holds_the_machine_awake_only_when_the_switch_is_on() {
        let (host, _commands) = PowerHost::new(false);
        host.set_turns("main", vec!["first".into()]);
        assert!(!host.is_busy());

        host.set_enabled(true);
        assert!(host.is_busy());

        host.set_turns("main", Vec::new());
        assert!(!host.is_busy());
    }

    #[test]
    fn identical_turn_sets_do_not_queue_extra_refreshes() {
        let (host, commands) = PowerHost::new(true);
        host.set_turns("main", vec!["a".into(), "a".into(), "b".into()]);
        assert!(matches!(commands.try_recv(), Ok(Command::Refresh)));

        host.set_turns("main", vec!["b".into(), "a".into()]);
        assert!(commands.try_recv().is_err());

        host.set_turns("main", vec!["a".into()]);
        assert!(matches!(commands.try_recv(), Ok(Command::Refresh)));
    }

    #[test]
    fn empty_sets_for_unknown_windows_are_a_no_op() {
        let (host, commands) = PowerHost::new(true);
        host.set_turns("missing", Vec::new());
        assert!(commands.try_recv().is_err());
    }

    #[test]
    fn toggling_only_queues_when_the_value_changes() {
        let (host, commands) = PowerHost::new(false);
        host.set_enabled(false);
        assert!(commands.try_recv().is_err());

        host.set_enabled(true);
        assert!(matches!(commands.try_recv(), Ok(Command::Refresh)));
        host.set_enabled(true);
        assert!(commands.try_recv().is_err());
    }

    #[test]
    fn closing_a_window_forgets_only_its_turns() {
        let (host, _commands) = PowerHost::new(true);
        host.set_turns("first", vec!["a".into()]);
        host.set_turns("second", vec!["b".into()]);
        host.forget_window("first");
        assert!(host.is_busy());

        host.forget_window("second");
        assert!(!host.is_busy());
    }
}
