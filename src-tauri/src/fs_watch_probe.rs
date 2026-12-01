//! Benchmark probe for the filesystem watcher (P5 report).
//!
//! Enabled only when `KERNELCODE_FS_WATCH_PROBE` points to a writable
//! directory. It watches the same load projects as the report's benchmark
//! with a raw `notify` watcher (no debounce) and appends one JSON line per
//! raw event and per pump emit to `events.jsonl`:
//!
//!   {"kind":"raw","cwd":"...","t":<epoch ms>}
//!   {"kind":"emit","cwd":"...","t":<epoch ms>}
//!
//! The committed host script (`scripts/p5-fs-watch-bench.mjs`) touches
//! files, compares the touch time with each line and samples CPU ticks of
//! the app process, so latency and CPU stay reproducible:
//!
//!   KERNELCODE_FS_WATCH_PROBE=/tmp/p5 ./target/release/kernelcode
//!
//! It also starts the watcher on the listed projects (`projects.txt`, one
//! per line) through the real command path and toggles it with the `start`
//! and `stop` marker files, so the CPU comparison has clean on and off
//! phases. Raw watchers live only during on phases; off phases have no
//! inotify descriptors of ours. No driver and no UI are involved; the
//! webview eval that the real UI adds per emitted burst is noted in the
//! report.

use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Manager};

use crate::fs_watch::FsWatchHost;

/// The probe is its own watcher owner, so a stop marker never drops a
/// window's watcher for the same project.
const OWNER: &str = "fs-watch-probe";

static SINK: OnceLock<Mutex<std::fs::File>> = OnceLock::new();

pub fn install(app: &AppHandle) {
    let Some(dir) = std::env::var_os("KERNELCODE_FS_WATCH_PROBE") else {
        return;
    };
    let dir = PathBuf::from(dir);
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let Ok(file) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("events.jsonl"))
    else {
        return;
    };
    let _ = SINK.set(Mutex::new(file));

    let projects = read_projects(&dir);
    let app = app.clone();
    std::thread::Builder::new()
        .name("fs-watch-probe".into())
        .spawn(move || {
            let (event_tx, event_rx) = mpsc::channel::<notify::Event>();
            let recorder_projects = projects.clone();
            std::thread::spawn(move || {
                for event in event_rx {
                    let cwd = recorder_projects
                        .iter()
                        .find(|root| event.paths.iter().any(|path| path.starts_with(root)))
                        .map(|root| root.to_string_lossy().to_string());
                    let Some(cwd) = cwd else { continue };
                    if !crate::fs_watch::relevant(&event, &cwd) {
                        continue;
                    }
                    record("raw", &cwd);
                }
            });

            // Raw watchers (ground truth for arrival time) plus the REAL
            // watcher path (queue, debounce, emit).
            let mut raw = start_raw(&projects, &event_tx);
            start_pump(&app, &projects);
            let _ = std::fs::write(dir.join("ready"), b"1");

            loop {
                if dir.join("start").exists() {
                    let _ = std::fs::remove_file(dir.join("start"));
                    raw.extend(start_raw(&projects, &event_tx));
                    start_pump(&app, &projects);
                    let _ = std::fs::write(dir.join("started"), b"1");
                }
                if dir.join("stop").exists() {
                    let _ = std::fs::remove_file(dir.join("stop"));
                    raw.clear();
                    let host = app.state::<FsWatchHost>();
                    for root in &projects {
                        host.stop(OWNER, &root.to_string_lossy());
                    }
                    let _ = std::fs::write(dir.join("stopped"), b"1");
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        })
        .ok();
}

fn start_pump(app: &AppHandle, projects: &[PathBuf]) {
    let host = app.state::<FsWatchHost>();
    for root in projects {
        host.watch(app.clone(), OWNER, root.to_string_lossy().to_string());
    }
}

fn start_raw(projects: &[PathBuf], tx: &mpsc::Sender<notify::Event>) -> Vec<RecommendedWatcher> {
    let mut keep = Vec::new();
    for root in projects {
        let tx = tx.clone();
        let mut watcher = match RecommendedWatcher::new(
            move |result: Result<notify::Event, notify::Error>| {
                if let Ok(event) = result {
                    let _ = tx.send(event);
                }
            },
            notify::Config::default(),
        ) {
            Ok(watcher) => watcher,
            Err(_) => continue,
        };
        if watcher.watch(root, RecursiveMode::NonRecursive).is_err() {
            continue;
        }
        let _ = watcher.watch(&root.join(".git"), RecursiveMode::NonRecursive);
        keep.push(watcher);
    }
    keep
}

fn read_projects(dir: &Path) -> Vec<PathBuf> {
    match std::fs::read_to_string(dir.join("projects.txt")) {
        Ok(text) => text
            .lines()
            .filter(|line| !line.trim().is_empty())
            .map(PathBuf::from)
            .collect(),
        Err(_) => (1..=5)
            .map(|n| PathBuf::from(format!("/tmp/opencode/p5/projects/p{n}")))
            .collect(),
    }
}

/// Called by the pump right before `emit`; a no-op unless the probe is on.
pub fn record(kind: &str, cwd: &str) {
    let Some(sink) = SINK.get() else {
        return;
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let line = format!(
        "{{\"kind\":\"{kind}\",\"cwd\":\"{}\",\"t\":{now}}}\n",
        cwd.replace('"', "\\\"")
    );
    if let Ok(mut file) = sink.lock() {
        let _ = file.write_all(line.as_bytes());
        let _ = file.flush();
    }
}
