use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

pub(crate) use crate::events::FS_CHANGED as FS_EVENT;
/// Burst coalescing: a checkout touches hundreds of files. One window per
/// burst keeps the webview out of the loop while the storm settles.
const DEBOUNCE: Duration = Duration::from_millis(150);
/// A sustained write storm emits at most twice per second, not never.
const MAX_WINDOW: Duration = Duration::from_millis(500);
/// Raw events queued before the watcher starts dropping new ones; a full
/// queue means a refresh was already scheduled for the same content.
const QUEUE_CAP: usize = 512;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FsChanged {
    cwd: String,
}

#[derive(Default)]
pub struct FsWatchHost {
    projects: Mutex<HashMap<String, Arc<WatchedPath>>>,
}

struct WatchedPath {
    names: Mutex<Option<RecommendedWatcher>>,
}

/// Paths whose writes carry no UI-relevant change. `node_modules` and
/// `target` churn thousands of events for one build; `.git/objects` is pack
/// noise (`.git` itself is watched for HEAD, index and refs).
fn ignored(path: &Path) -> bool {
    let parts: Vec<&std::ffi::OsStr> = path
        .components()
        .map(|component| component.as_os_str())
        .collect();
    if parts.iter().any(|part| {
        **part == *std::ffi::OsStr::new("node_modules") || **part == *std::ffi::OsStr::new("target")
    }) {
        return true;
    }
    parts.windows(2).any(|window| {
        window[0] == ".git"
            && matches!(
                window[1].to_str().unwrap_or(""),
                "objects" | "hooks" | "tmp" | "tmp_*" | "lfs"
            )
    })
}

/// Skip the "someone read it" noise; kept events are data or name changes
/// inside the project that would redraw the tree or the git badges.
pub(crate) fn relevant(event: &notify::Event, cwd: &str) -> bool {
    matches!(
        event.kind,
        notify::EventKind::Create(_) | notify::EventKind::Remove(_) | notify::EventKind::Modify(_)
    ) && event
        .paths
        .iter()
        .any(|path| path.starts_with(cwd) && !ignored(path))
}

impl FsWatchHost {
    /// Watch a project root. Returns false (idempotent) when the OS is out
    /// of watch descriptors (inotify ENOSPC) or the crates core is missing;
    /// the pre-watcher behavior (focus refresh, remote 5 s poll) stays.
    pub fn watch(&self, app: AppHandle, cwd: String) -> bool {
        let mut projects = self.projects.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(existing) = projects.get(&cwd) {
            return existing
                .names
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .is_some();
        }
        let (raw_tx, raw_rx) = mpsc::sync_channel::<notify::Event>(QUEUE_CAP);
        let mut watcher = match RecommendedWatcher::new(
            move |result: Result<notify::Event, notify::Error>| {
                if let Ok(event) = result {
                    let _ = raw_tx.try_send(event);
                }
            },
            notify::Config::default(),
        ) {
            Ok(watcher) => watcher,
            Err(_) => return false,
        };
        let root = PathBuf::from(&cwd);
        if watcher.watch(&root, RecursiveMode::NonRecursive).is_err() {
            return false;
        }
        // The tree reads `.git/HEAD`, `.git/index` and the refs; losing this
        // one only costs git-badge latency, not the watcher.
        let _ = watcher.watch(&root.join(".git"), RecursiveMode::NonRecursive);

        let watched = Arc::new(WatchedPath {
            names: Mutex::new(Some(watcher)),
        });
        projects.insert(cwd.clone(), watched);
        spawn_pump(app, cwd, raw_rx);
        true
    }

    /// Follow a visible branch of the tree (an expanded directory). A failed
    /// add only leaves that branch unwatched.
    pub fn watch_dir(&self, cwd: &str, dir: &str) {
        let projects = self.projects.lock().unwrap_or_else(|e| e.into_inner());
        let Some(entry) = projects.get(cwd) else {
            return;
        };
        let mut names = entry.names.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(watcher) = names.as_mut() {
            let _ = watcher.watch(Path::new(dir), RecursiveMode::NonRecursive);
        }
    }

    pub fn stop(&self, cwd: &str) {
        let mut projects = self.projects.lock().unwrap_or_else(|e| e.into_inner());
        let _ = projects.remove(cwd).map(|entry| {
            // Dropping the watcher cancels its watches; the pump exits when
            // the sender half of its channel goes away.
            entry.names.lock().unwrap_or_else(|e| e.into_inner()).take()
        });
    }
}

/// Event pump: drop noise, coalesce bursts into one payload per window, then
/// tell the webview. Each project has its own pump, cwd and channel.
fn spawn_pump(app: AppHandle, cwd: String, raw_rx: mpsc::Receiver<notify::Event>) {
    std::thread::Builder::new()
        .name("fs-watch".into())
        .spawn(move || {
            // When the current burst opened and when the next payload flies.
            let mut window_start: Option<Instant> = None;
            let mut emit_at: Option<Instant> = None;
            loop {
                let now = Instant::now();
                if emit_at.is_some_and(|at| at <= now) {
                    crate::fs_watch_probe::record("emit", &cwd);
                    let _ = app.emit(FS_EVENT, FsChanged { cwd: cwd.clone() });
                    emit_at = None;
                    window_start = None;
                    continue;
                }
                // Idle: sleep in slices so a dropped channel still ends the
                // pump instead of parking it forever.
                let wait = emit_at
                    .map(|at| at - now)
                    .unwrap_or(Duration::from_secs(60));
                match raw_rx.recv_timeout(wait) {
                    Ok(event) => {
                        if !relevant(&event, &cwd) {
                            continue;
                        }
                        let now = Instant::now();
                        let start = *window_start.get_or_insert(now);
                        emit_at = Some(
                            emit_at
                                .unwrap_or(now + DEBOUNCE)
                                .max(now + DEBOUNCE)
                                .min(start + MAX_WINDOW),
                        );
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => continue,
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                }
            }
        })
        .ok();
}

#[tauri::command(async)]
pub fn fs_watch(host: State<'_, FsWatchHost>, app: AppHandle, projects: Vec<String>) -> Vec<bool> {
    let mut enabled = Vec::with_capacity(projects.len());
    for cwd in projects {
        if cwd.trim().is_empty() {
            enabled.push(false);
            continue;
        }
        enabled.push(host.watch(app.clone(), cwd));
    }
    enabled
}

#[tauri::command]
pub fn fs_watch_add(host: State<FsWatchHost>, cwd: String, path: String) -> bool {
    if path.is_empty() {
        return false;
    }
    host.watch_dir(&cwd, &path);
    true
}

#[tauri::command]
pub fn fs_watch_stop(host: State<FsWatchHost>, cwd: String) {
    host.stop(&cwd);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignored_paths_drop_the_noise() {
        assert!(ignored(Path::new("/p/node_modules/a.js")));
        assert!(ignored(Path::new("/p/node_modules/vite/node_modules/d")));
        assert!(ignored(Path::new("/p/target/debug/artifact")));
        assert!(ignored(Path::new("/p/.git/objects/ab/cdef")));
        assert!(ignored(Path::new("/p/.git/lfs/objects/a")));
        assert!(!ignored(Path::new("/p/src/main.rs")));
        assert!(!ignored(Path::new("/p/.git/index")));
        assert!(!ignored(Path::new("/p/git-ignored")));
    }

    #[test]
    fn relevant_keeps_data_changes_inside_the_project() {
        let create = notify::Event::default()
            .set_kind(notify::EventKind::Create(notify::event::CreateKind::File))
            .add_path(PathBuf::from("/p/src/main.rs"));
        assert!(relevant(&create, "/p"));

        let outside = notify::Event::default()
            .set_kind(notify::EventKind::Modify(notify::event::ModifyKind::Data(
                notify::event::DataChange::Any,
            )))
            .add_path(PathBuf::from("/other/src/main.rs"));
        assert!(!relevant(&outside, "/p"));

        let noise = notify::Event::default()
            .set_kind(notify::EventKind::Modify(notify::event::ModifyKind::Data(
                notify::event::DataChange::Any,
            )))
            .add_path(PathBuf::from("/p/target/artifact"));
        assert!(!relevant(&noise, "/p"));

        let read = notify::Event::default()
            .set_kind(notify::EventKind::Access(notify::event::AccessKind::Read))
            .add_path(PathBuf::from("/p/src/main.rs"));
        assert!(!relevant(&read, "/p"));
    }
}
