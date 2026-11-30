use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::dirs_home;
use crate::error::{AppError, AppResult};
use crate::fs::expand_home;
use crate::passwd_identity;

use crate::events::{
    HARNESS_EXIT as EXIT_EVENT, HARNESS_SSE as SSE_EVENT, HARNESS_SSE_END as SSE_END_EVENT,
    HARNESS_STDERR as STDERR_EVENT, HARNESS_STDOUT as STDOUT_EVENT,
};
/// Short enough that `harness_sse_close` reaches an idle reader; the reader is
/// reusable after a timeout, so open streams keep working.
const SSE_READ_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct HarnessLine {
    session_id: String,
    line: String,
}

/// Stdout lines in arrival order; one event carries every line from a window.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct HarnessLines {
    session_id: String,
    lines: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct HarnessExit {
    session_id: String,
    code: Option<i32>,
    pid: u32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct HarnessSseBatch {
    session_id: String,
    events: Vec<String>,
}

/// Each `emit` is a JS eval in every window, and a streaming agent prints a
/// line per token. Coalesce to about one hop per frame, like `pty-data`.
const OUTPUT_COALESCE: Duration = Duration::from_millis(16);
/// A huge tool result shouldn't hold back the lines queued behind it.
const OUTPUT_BATCH_BYTES: usize = 1 << 20;
/// How long an exit waits for its last output. A grandchild that inherited
/// stdout can hold the pipe open after the agent itself has gone.
const OUTPUT_DRAIN_WAIT: Duration = Duration::from_millis(500);
/// An event stream hands its work to this many queued frames at most. Past the
/// cap the reader tears the stream down so the supervisor can reconnect into a
/// fresh consumer instead of buffering an unbounded backlog.
const SSE_QUEUE_CAP: usize = 4096;
/// One SSE frame this size (its accumulated `data` payload) is dropped whole.
const SSE_FRAME_MAX_BYTES: usize = 1 << 20;

fn run_output_batcher<F>(rx: mpsc::Receiver<String>, done_tx: mpsc::Sender<()>, mut emit: F)
where
    F: FnMut(Vec<String>) + Send,
{
    let mut last_emit: Option<Instant> = None;
    while let Ok(first) = rx.recv() {
        let mut bytes = first.len();
        let mut batch = vec![first];
        if let Some(deadline) = last_emit.map(|at| at + OUTPUT_COALESCE) {
            while bytes < OUTPUT_BATCH_BYTES {
                let Some(wait) = deadline.checked_duration_since(Instant::now()) else {
                    break;
                };
                match rx.recv_timeout(wait) {
                    Ok(item) => {
                        bytes += item.len();
                        batch.push(item);
                    }
                    Err(_) => break,
                }
            }
        }
        while bytes < OUTPUT_BATCH_BYTES {
            let Ok(item) = rx.try_recv() else { break };
            bytes += item.len();
            batch.push(item);
        }
        emit(batch);
        last_emit = Some(Instant::now());
    }
    let _ = done_tx.send(());
}

/// Result of a single bounded line read. `TooLong` means the whole physical
/// line, including its newline, was drained and discarded; the caller decides
/// whether to drop the frame it belongs to.
pub(crate) enum BoundedLine {
    Line(Vec<u8>),
    TooLong,
    Eof,
    /// The reader timed out with no further bytes available.
    TimedOut,
    Failed,
}

fn strip_line_eol(mut line: Vec<u8>) -> Vec<u8> {
    // Same EOL handling as `BufRead::lines()`, including a trailing bare CR.
    if line.last() == Some(&b'\n') {
        line.pop();
    }
    if line.last() == Some(&b'\r') {
        line.pop();
    }
    line
}

/// `BufRead::lines()` allocates the entire line before returning, so a peer
/// that never sends `\n` can grow a `String` without bound. Read at most `max`
/// bytes into memory and drain the rest of an oversized line in place.
pub(crate) fn read_bounded_line<R: BufRead>(reader: &mut R, max: usize) -> BoundedLine {
    let mut line = Vec::new();
    let mut overlong = false;
    loop {
        let buf = match reader.fill_buf() {
            Ok(buf) => buf,
            // `BufRead::lines()` retries EINTR. Keep that behavior here: a
            // signal must not tear down an otherwise healthy harness stream.
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            // The old `lines()` path dropped a partially read line on the same
            // errors; keep that behavior so an idle stream stays usable.
            Err(error) if matches!(error.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) => {
                return BoundedLine::TimedOut
            }
            Err(_) => return BoundedLine::Failed,
        };
        if buf.is_empty() {
            return if overlong {
                BoundedLine::TooLong
            } else if line.is_empty() {
                BoundedLine::Eof
            } else {
                BoundedLine::Line(strip_line_eol(line))
            };
        }
        if let Some(pos) = buf.iter().position(|byte| *byte == b'\n') {
            let take = pos + 1;
            let space = max.saturating_sub(line.len());
            line.extend_from_slice(&buf[..take.min(space)]);
            reader.consume(take);
            return if overlong || take > space {
                BoundedLine::TooLong
            } else {
                BoundedLine::Line(strip_line_eol(line))
            };
        }
        let space = max.saturating_sub(line.len());
        if space == 0 {
            overlong = true;
            let buffered = buf.len();
            reader.consume(buffered);
        } else {
            let take = space.min(buf.len());
            line.extend_from_slice(&buf[..take]);
            reader.consume(take);
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct HarnessSseEnd {
    session_id: String,
    error: Option<String>,
    /// Frames the stream could not hand to the renderer: an oversized frame or
    /// frames the bounded intake refused. The supervisor reconnects on this.
    dropped: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HarnessHttpResponse {
    pub status: u16,
    pub body: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenCodeBinary {
    pub path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfiguredBinary {
    pub path: String,
    pub args: Option<Vec<String>>,
}

struct LiveChild {
    cwd: PathBuf,
    stdin: Mutex<ChildStdin>,
    pid: u32,
    identity: Option<String>,
}

pub(crate) struct LiveSse {
    stop: Arc<AtomicBool>,
}

struct HarnessInner {
    children: HashMap<String, Arc<LiveChild>>,
    epochs: HashMap<String, u64>,
}

pub struct HarnessHost {
    inner: Mutex<HarnessInner>,
    sse: Mutex<HashMap<String, Arc<LiveSse>>>,
    runtime_binary_paths: Mutex<Option<HashMap<String, String>>>,
    /// Bumped by `kill_all` so a spawn that started before quit cannot reinsert.
    kill_all_gen: AtomicU64,
}

impl HarnessHost {
    pub(crate) fn runtime_binary_path(&self, provider: &str) -> Option<String> {
        self.runtime_binary_paths
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .as_ref()?
            .get(provider)
            .map(|path| path.trim().to_owned())
            .filter(|path| !path.is_empty())
    }

    pub(crate) fn has_working_dir(&self, path: &Path) -> bool {
        self.lock_inner()
            .children
            .values()
            .any(|child| crate::worktrees::contains_working_dir(path, &child.cwd))
    }

    pub fn new() -> Self {
        Self {
            inner: Mutex::new(HarnessInner {
                children: HashMap::new(),
                epochs: HashMap::new(),
            }),
            sse: Mutex::new(HashMap::new()),
            runtime_binary_paths: Mutex::new(None),
            kill_all_gen: AtomicU64::new(0),
        }
    }

    fn lock_inner(&self) -> std::sync::MutexGuard<'_, HarnessInner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// True only while `live` is still the stream registered for `session_id`.
    /// A superseded or closed stream must not emit an end event: the renderer
    /// would read it as the end of the stream that replaced it.
    pub(crate) fn is_current_sse(&self, session_id: &str, live: &Arc<LiveSse>) -> bool {
        self.sse
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(session_id)
            .is_some_and(|current| Arc::ptr_eq(current, live))
    }

    fn get(&self, session_id: &str) -> Option<Arc<LiveChild>> {
        self.lock_inner().children.get(session_id).cloned()
    }

    pub(crate) fn process_roots(&self) -> Vec<crate::resources::ProcessRoot> {
        self.lock_inner()
            .children
            .iter()
            .map(|(id, child)| crate::resources::ProcessRoot {
                session_id: id.clone(),
                pid: child.pid,
                identity: child.identity.clone(),
                cwd: child.cwd.to_string_lossy().into_owned(),
            })
            .collect()
    }

    /// Stamp this spawn and drop any child already registered under the id.
    fn begin_spawn(&self, session_id: &str) -> (u64, u64, Option<Arc<LiveChild>>) {
        let mut inner = self.lock_inner();
        let kill_all = self.kill_all_gen.load(Ordering::SeqCst);
        let epoch = inner.epochs.entry(session_id.to_string()).or_insert(0);
        *epoch += 1;
        let epoch = *epoch;
        let prev = inner.children.remove(session_id);
        (epoch, kill_all, prev)
    }

    #[cfg(all(test, unix))]
    fn spawn_stamp_current(&self, session_id: &str, epoch: u64, kill_all: u64) -> bool {
        let inner = self.lock_inner();
        self.kill_all_gen.load(Ordering::SeqCst) == kill_all
            && inner.epochs.get(session_id) == Some(&epoch)
    }

    /// Keep the child only if nothing cancelled this spawn while it was forking.
    fn install_spawn(
        &self,
        session_id: String,
        epoch: u64,
        kill_all: u64,
        live: Arc<LiveChild>,
    ) -> Option<Arc<LiveChild>> {
        let mut inner = self.lock_inner();
        if self.kill_all_gen.load(Ordering::SeqCst) != kill_all
            || inner.epochs.get(&session_id) != Some(&epoch)
        {
            return Some(live);
        }
        if let Some(prev) = inner.children.insert(session_id, live) {
            terminate(prev.pid);
        }
        None
    }

    fn kill_session(&self, session_id: &str) -> Option<Arc<LiveChild>> {
        let mut inner = self.lock_inner();
        *inner.epochs.entry(session_id.to_string()).or_insert(0) += 1;
        inner.children.remove(session_id)
    }

    fn remove_if_pid(&self, session_id: &str, pid: u32) -> Option<Arc<LiveChild>> {
        let mut inner = self.lock_inner();
        if inner.children.get(session_id).map(|live| live.pid) != Some(pid) {
            return None;
        }
        inner.children.remove(session_id)
    }

    pub(crate) fn kill_all(&self) {
        let kids: Vec<Arc<LiveChild>> = {
            let mut inner = self.lock_inner();
            self.kill_all_gen.fetch_add(1, Ordering::SeqCst);
            inner.children.drain().map(|(_, child)| child).collect()
        };
        self.stop_all_sse();
        let pids: Vec<u32> = kids.iter().map(|live| live.pid).collect();
        // Drop stdin before signaling so ACP CLIs that watch the pipe can exit.
        drop(kids);
        terminate_all(&pids);
    }

    fn insert_sse(&self, session_id: String, live: Arc<LiveSse>) -> Option<Arc<LiveSse>> {
        self.sse
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(session_id, live)
    }

    fn stop_sse(&self, session_id: &str) {
        if let Some(live) = self
            .sse
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(session_id)
        {
            live.stop.store(true, Ordering::SeqCst);
        }
    }

    fn stop_all_sse(&self) {
        let streams: Vec<Arc<LiveSse>> = {
            let mut map = self.sse.lock().unwrap_or_else(|e| e.into_inner());
            map.drain().map(|(_, live)| live).collect()
        };
        for live in streams {
            live.stop.store(true, Ordering::SeqCst);
        }
    }
}

impl Drop for HarnessHost {
    fn drop(&mut self) {
        self.kill_all();
    }
}

mod exec;
mod http;
mod mcp;
mod process;
mod resolve;
mod supervise;

pub(crate) use exec::*;
pub(crate) use http::*;
pub(crate) use mcp::*;
pub(crate) use process::*;
pub(crate) use resolve::*;
pub(crate) use supervise::*;

#[cfg(unix)]
#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::process::CommandExt;

    fn spawn_group(script: &str) -> std::process::Child {
        Command::new("sh")
            .args(["-c", script])
            .process_group(0)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn test process")
    }

    fn wait_dead(pid: u32, child: &mut std::process::Child) -> bool {
        for _ in 0..40 {
            let _ = child.try_wait();
            // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
            let leader_gone = unsafe { libc::kill(pid as i32, 0) != 0 };
            // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
            let group_gone = unsafe { libc::kill(-(pid as i32), 0) != 0 };
            if leader_gone && group_gone {
                return true;
            }
            thread::sleep(Duration::from_millis(50));
        }
        false
    }

    /// A real child so `install_spawn` can be exercised directly, rather than
    /// through a helper that re-states its condition.
    fn live_child() -> (Arc<LiveChild>, std::process::Child) {
        let mut child = Command::new("sleep")
            .arg("30")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn test process");
        let pid = child.id();
        let stdin = child.stdin.take().expect("test child stdin");
        (
            Arc::new(LiveChild {
                cwd: PathBuf::from("/test"),
                stdin: Mutex::new(stdin),
                pid,
                identity: crate::resources::identity(pid),
            }),
            child,
        )
    }

    fn reap(mut child: std::process::Child) {
        let _ = child.kill();
        let _ = child.wait();
    }

    #[test]
    fn install_spawn_keeps_a_child_nothing_cancelled() {
        let host = HarnessHost::new();
        let (epoch, kill_all, _) = host.begin_spawn("s1");
        let (live, child) = live_child();
        let pid = live.pid;
        assert!(host
            .install_spawn("s1".into(), epoch, kill_all, live)
            .is_none());
        assert_eq!(host.get("s1").map(|live| live.pid), Some(pid));
        reap(child);
    }

    #[test]
    fn install_spawn_rejects_a_child_killed_mid_spawn() {
        let host = HarnessHost::new();
        let (epoch, kill_all, _) = host.begin_spawn("s1");
        host.kill_session("s1");
        let (live, child) = live_child();
        assert!(host
            .install_spawn("s1".into(), epoch, kill_all, live)
            .is_some());
        assert!(host.get("s1").is_none());
        reap(child);
    }

    #[test]
    fn install_spawn_rejects_a_child_after_kill_all() {
        let host = HarnessHost::new();
        let (epoch, kill_all, _) = host.begin_spawn("s1");
        host.kill_all();
        let (live, child) = live_child();
        assert!(host
            .install_spawn("s1".into(), epoch, kill_all, live)
            .is_some());
        assert!(host.get("s1").is_none());
        reap(child);
    }

    #[test]
    fn kill_during_spawn_invalidates_the_stamp() {
        let host = HarnessHost::new();
        let (epoch, kill_all, prev) = host.begin_spawn("s1");
        assert!(prev.is_none());
        assert!(host.spawn_stamp_current("s1", epoch, kill_all));
        host.kill_session("s1");
        assert!(!host.spawn_stamp_current("s1", epoch, kill_all));
    }

    #[test]
    fn overlapping_spawn_invalidates_the_earlier_one() {
        let host = HarnessHost::new();
        let first = host.begin_spawn("s1");
        let second = host.begin_spawn("s1");
        assert!(!host.spawn_stamp_current("s1", first.0, first.1));
        assert!(host.spawn_stamp_current("s1", second.0, second.1));
    }

    #[test]
    fn kill_all_rejects_an_in_flight_spawn() {
        let host = HarnessHost::new();
        let (epoch, kill_all, _) = host.begin_spawn("s1");
        host.kill_all();
        assert!(!host.spawn_stamp_current("s1", epoch, kill_all));
    }

    #[test]
    fn terminate_reaps_the_process_group() {
        let mut child = spawn_group("sleep 30 & sleep 30");
        let pid = child.id();
        assert!(tree_alive(pid));
        terminate_after(pid, Duration::from_millis(100));
        if !wait_dead(pid, &mut child) {
            let _ = child.kill();
            panic!("process group survived terminate");
        }
    }

    /// A zombie still answers `kill(pid, 0)`, so wait for the kernel to reap
    /// the orphan as well as for the signal to land.
    fn process_gone(pid: u32) -> bool {
        if !process_alive(pid) {
            return true;
        }
        std::fs::read_to_string(format!("/proc/{pid}/stat"))
            .ok()
            .and_then(|stat| {
                let state = stat.split_whitespace().nth(2)?;
                Some(state == "Z")
            })
            .unwrap_or(false)
    }

    #[test]
    fn a_killed_parent_takes_its_children_with_it() {
        let mut helper = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "--ignored",
                "harness::tests::pdeathsig_probe",
                "--nocapture",
            ])
            .env("KERNELCODE_PDEATHSIG_PROBE", "1")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn probe");
        let stdout = helper.stdout.take().expect("probe stdout");
        let mut lines = BufReader::new(stdout).lines();
        let pid = loop {
            let line = lines
                .next()
                .expect("probe exited before printing its child")
                .expect("read probe line");
            if let Some(pid) = line.trim().strip_prefix("child=") {
                break pid.parse::<u32>().expect("child pid");
            }
        };
        assert!(process_alive(pid));

        // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
        unsafe { libc::kill(helper.id() as libc::pid_t, libc::SIGKILL) };
        let _ = helper.wait();

        let deadline = Instant::now() + Duration::from_secs(5);
        let mut gone = false;
        while Instant::now() < deadline {
            if process_gone(pid) {
                gone = true;
                break;
            }
            thread::sleep(Duration::from_millis(20));
        }
        if !gone {
            // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
            unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
        }
        assert!(gone, "child survived its parent's SIGKILL");
    }

    /// Runs in a child test process: spawn a managed child, print its pid,
    /// then wait to be killed. Waiting on the child would defeat the probe:
    /// the parent must die while the child is still running.
    #[test]
    #[ignore]
    #[allow(clippy::zombie_processes)]
    fn pdeathsig_probe() {
        if std::env::var_os("KERNELCODE_PDEATHSIG_PROBE").is_none() {
            return;
        }
        let mut cmd = Command::new("sleep");
        cmd.arg("30")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        isolate_child(&mut cmd);
        let child = cmd.spawn().expect("spawn probe child");
        println!("child={}", child.id());
        let _ = std::io::stdout().flush();
        thread::sleep(Duration::from_secs(30));
    }

    #[test]
    fn kill_completes_while_a_stdin_write_is_blocked() {
        use std::io::Write;
        let host = HarnessHost::new();
        // `sleep` never drains stdin: filling the pipe wedges the writer while
        // it holds the stdin mutex — the worst case recovery must survive.
        let (live, mut child) = live_child();
        host.lock_inner()
            .children
            .insert("wedged".to_string(), live.clone());
        let writer = thread::spawn(move || {
            let payload = vec![b'x'; 8 * 1024 * 1024];
            let mut stdin = live.stdin.lock().unwrap_or_else(|e| e.into_inner());
            let _ = stdin.write_all(&payload);
        });
        thread::sleep(Duration::from_millis(200));
        // Kill needs neither the stdin mutex nor the writer's thread.
        let live = host
            .kill_session("wedged")
            .expect("wedged child registered");
        terminate(live.pid);
        let deadline = Instant::now() + Duration::from_secs(15);
        while !writer.is_finished() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(50));
        }
        assert!(writer.is_finished(), "blocked write survived the kill");
        let _ = writer.join();
        let _ = child.wait();
    }

    #[test]
    fn terminate_escalates_to_sigkill() {
        let mut child = spawn_group("trap '' TERM; while true; do sleep 1; done");
        let pid = child.id();
        assert!(tree_alive(pid));
        terminate_after(pid, Duration::from_millis(150));
        if !wait_dead(pid, &mut child) {
            let _ = child.kill();
            panic!("SIGTERM-ignoring process survived SIGKILL escalate");
        }
    }

    #[test]
    fn terminate_escalates_after_group_leader_exits() {
        let mut child = spawn_group(
            "trap 'exit 0' TERM; sh -c 'trap \"\" TERM; while true; do sleep 1; done' & wait",
        );
        let pid = child.id();
        assert!(tree_alive(pid));
        terminate_after(pid, Duration::from_millis(150));
        if !wait_dead(pid, &mut child) {
            let _ = child.kill();
            panic!("process group survived after its leader exited");
        }
    }

    fn live_group(script: &str) -> (Arc<LiveChild>, std::process::Child) {
        let mut child = Command::new("sh")
            .args(["-c", script])
            .process_group(0)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn grouped child");
        let pid = child.id();
        let stdin = child.stdin.take().expect("grouped child stdin");
        (
            Arc::new(LiveChild {
                cwd: PathBuf::from("/test"),
                stdin: Mutex::new(stdin),
                pid,
                identity: crate::resources::identity(pid),
            }),
            child,
        )
    }

    #[test]
    fn kill_all_reaps_term_ignoring_children_before_return() {
        let host = HarnessHost::new();
        let (epoch, kill_all, _) = host.begin_spawn("s1");
        let (live, child) = live_group("trap '' TERM; while true; do sleep 1; done");
        let pid = live.pid;
        // `harness_spawn` always leaves a thread owning the `Child`. Without one
        // the SIGKILLed leader lingers as a zombie that `kill(pid, 0)` still
        // answers, so the test would not be exercising the real shutdown.
        let waiter = thread::spawn(move || {
            let mut child = child;
            let _ = child.wait();
        });
        assert!(host
            .install_spawn("s1".into(), epoch, kill_all, live)
            .is_none());
        host.kill_all();
        let alive = tree_alive(pid);
        let _ = waiter.join();
        assert!(
            !alive,
            "kill_all returned while the harness tree was still alive"
        );
    }

    #[test]
    fn reap_snapshots_kills_a_marked_orphan() {
        let mut child = Command::new("sh")
            .args(["-c", "trap '' TERM; while true; do sleep 1; done"])
            .process_group(0)
            .env(HARNESS_PARENT_ENV, "2147483646")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn marked orphan");
        let pid = child.id();
        reap_snapshots(
            &[ProcessSnapshot {
                pid,
                ppid: 1,
                args: "/Users/n/.local/bin/opencode acp".into(),
                harness_parent: Some(2_147_483_646),
            }],
            std::process::id(),
        );
        if !wait_dead(pid, &mut child) {
            let _ = child.kill();
            panic!("marked orphan survived reap_snapshots");
        }
    }

    #[test]
    fn reap_snapshots_spares_children_of_this_process() {
        let mut child = Command::new("sleep")
            .arg("30")
            .process_group(0)
            .env(HARNESS_PARENT_ENV, std::process::id().to_string())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("spawn live child");
        let pid = child.id();
        reap_snapshots(
            &[ProcessSnapshot {
                pid,
                ppid: std::process::id(),
                args: "sleep 30".into(),
                harness_parent: Some(std::process::id()),
            }],
            std::process::id(),
        );
        if !tree_alive(pid) {
            let _ = child.try_wait();
            panic!("reap_snapshots killed a child of this process");
        }
        reap(child);
    }

    /// The marker is what lets the next launch tell a crashed run's leftovers
    /// from a live instance's children. Every spawn funnels through
    /// `isolate_child`, so losing it here silently un-reaps probes and shells.
    #[cfg(unix)]
    #[test]
    fn only_text_file_busy_is_worth_respawning_for() {
        assert!(is_text_file_busy(&std::io::Error::from_raw_os_error(
            libc::ETXTBSY
        )));
        assert!(!is_text_file_busy(&std::io::Error::from_raw_os_error(
            libc::ENOENT
        )));
        assert!(!is_text_file_busy(&std::io::Error::other("no errno")));
    }

    #[test]
    fn isolate_child_stamps_the_reap_marker() {
        let pid = std::process::id().to_string();
        let mut cmd = Command::new("true");
        isolate_child(&mut cmd);
        assert!(cmd.get_envs().any(|(key, value)| {
            key == std::ffi::OsStr::new(HARNESS_PARENT_ENV)
                && value == Some(std::ffi::OsStr::new(pid.as_str()))
        }));
    }

    #[test]
    fn runtime_binary_paths_stay_fixed_for_the_process() {
        let runtime = Mutex::new(None);
        let old = HashMap::from([("opencode".to_string(), "/old".to_string())]);
        let new = HashMap::from([("opencode".to_string(), "/new".to_string())]);

        assert_eq!(initialize_runtime_binary_paths(&runtime, old.clone()), old);
        assert_eq!(initialize_runtime_binary_paths(&runtime, new), old);
    }

    #[test]
    fn which_in_path_takes_the_first_executable_hit() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("kernelcode-which-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (empty, unreadable, real) = (dir.join("a"), dir.join("b"), dir.join("c"));
        for sub in [&empty, &unreadable, &real] {
            std::fs::create_dir_all(sub).unwrap();
        }

        // A same-named file that is not executable must not win.
        let decoy = unreadable.join("opencode");
        std::fs::write(&decoy, b"not a program\n").unwrap();
        std::fs::set_permissions(&decoy, std::fs::Permissions::from_mode(0o644)).unwrap();

        let target = real.join("opencode");
        std::fs::write(&target, b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755)).unwrap();

        let path = format!(
            "{}::{}:{}",
            empty.display(),
            unreadable.display(),
            real.display()
        );
        assert_eq!(which_in_path(&path, "opencode"), Some(target));
        assert_eq!(which_in_path(&path, "codex"), None);
        assert_eq!(which_in_path("", "opencode"), None);

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A stand-in CLI that answers `--version` and nothing else.
    fn fake_opencode(dir: &Path, name: &str, version: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;

        let path = dir.join(name);
        std::fs::write(
            &path,
            format!("#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo \"{version}\"; fi\n"),
        )
        .unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        path
    }

    fn scratch_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("kernelcode-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// With more than one distinct executable the first candidate wins, so the
    /// version floor reports "too old" against the binary the user actually has
    /// instead of silently switching installs.
    #[test]
    fn pick_opencode_binary_keeps_the_first_candidate() {
        let dir = scratch_dir("opencode-pick-first");
        let first = fake_opencode(&dir, "opencode", "opencode v1.18.2");
        let second = fake_opencode(&dir, "opencode-copy", "opencode v2.1.4");

        assert_eq!(
            pick_opencode_binary(vec![first.clone(), second]),
            Some(first.clone())
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Two paths can point at one install through a symlink. Dedupe has to
    /// leave a single candidate so the probe runs once.
    #[test]
    fn distinct_opencode_binaries_collapses_a_symlink_onto_its_target() {
        let dir = scratch_dir("opencode-pick-symlink");
        let real = fake_opencode(&dir, "opencode", "opencode v2.1.4");
        let link = dir.join("opencode-link");
        std::os::unix::fs::symlink(&real, &link).unwrap();

        assert_eq!(
            distinct_opencode_binaries(vec![link.clone(), real.clone()]),
            vec![link]
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A script shim is a different file from the binary it execs, so both
    /// survive dedupe and the first offered path wins.
    #[test]
    fn pick_opencode_binary_keeps_the_first_for_a_script_shim() {
        use std::os::unix::fs::PermissionsExt;

        let dir = scratch_dir("opencode-pick-script-shim");
        let real = fake_opencode(&dir, "opencode", "opencode v2.1.4");
        let shim = dir.join("opencode-shim");
        std::fs::write(
            &shim,
            "#!/bin/sh\nexec \"$(dirname \"$0\")/opencode\" \"$@\"\n",
        )
        .unwrap();
        std::fs::set_permissions(&shim, std::fs::Permissions::from_mode(0o755)).unwrap();

        assert_eq!(
            distinct_opencode_binaries(vec![real.clone(), shim.clone()]).len(),
            2
        );
        assert_eq!(
            pick_opencode_binary(vec![real.clone(), shim.clone()]),
            Some(real)
        );

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pick_opencode_binary_ignores_missing_and_non_executable_candidates() {
        use std::os::unix::fs::PermissionsExt;

        let dir = scratch_dir("opencode-pick-skip");
        let decoy = dir.join("opencode");
        std::fs::write(&decoy, b"not a program\n").unwrap();
        std::fs::set_permissions(&decoy, std::fs::Permissions::from_mode(0o644)).unwrap();

        assert_eq!(pick_opencode_binary(vec![dir.join("absent"), decoy]), None);

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The configured path must name the `opencode` binary; anything else is
    /// still rejected, so a mistyped path cannot point the app at an arbitrary
    /// executable.
    #[test]
    fn configured_binary_accepts_the_opencode_name() {
        let dir = scratch_dir("opencode-configured-names");
        let stable = fake_opencode(&dir, "opencode", "opencode v2.1.4");
        let legacy = fake_opencode(&dir, "opencode2", "opencode v2.1.4");
        let other = fake_opencode(&dir, "opencode3", "opencode v2.1.4");

        assert_eq!(
            resolve_configured_harness_binary(
                &stable.to_string_lossy(),
                "opencode",
                OPENCODE_BINARY_NAMES
            ),
            Ok(stable)
        );
        assert!(resolve_configured_harness_binary(
            &legacy.to_string_lossy(),
            "opencode",
            OPENCODE_BINARY_NAMES
        )
        .is_err());
        assert!(resolve_configured_harness_binary(
            &other.to_string_lossy(),
            "opencode",
            OPENCODE_BINARY_NAMES
        )
        .is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn configured_binary_still_rejects_relative_and_nul_paths() {
        for bad in ["opencode", "./opencode", "bin/opencode"] {
            assert!(
                resolve_configured_harness_binary(bad, "opencode", OPENCODE_BINARY_NAMES).is_err()
            );
        }
        assert!(resolve_configured_harness_binary(
            "/tmp/open\0code",
            "opencode",
            OPENCODE_BINARY_NAMES
        )
        .is_err());
    }

    /// The real `opencode --version` prints `opencode v2.1.4`. The version
    /// token may carry or drop the `v` and may carry a build suffix; the
    /// provider marker stays required, so a file that prints a bare semver or
    /// another tool's version is still rejected.
    #[test]
    fn configured_binary_version_accepts_the_shapes_opencode_prints() {
        let dir = scratch_dir("opencode-version-shapes");

        for (name, line) in [
            ("opencode-v", "opencode v2.1.4"),
            ("opencode-bare", "opencode 2.1.4"),
            ("opencode-build", "opencode v2.1.0-next.5"),
            ("opencode-meta", "opencode v2.1.4+build.9"),
        ] {
            let path = fake_opencode(&dir, name, line);
            assert_eq!(
                validate_harness_binary_version("opencode", &path),
                Ok(()),
                "{line}"
            );
        }

        for (name, line) in [
            ("bare-semver", "2.1.4"),
            ("other-cli", "node v22.1.0"),
            ("no-version", "opencode next"),
            ("two-parts", "opencode v2.1"),
            ("v1-release", "opencode v1.7.2"),
            ("v10-release", "opencode v10.0.0"),
        ] {
            let path = fake_opencode(&dir, name, line);
            assert!(
                validate_harness_binary_version("opencode", &path).is_err(),
                "{line}"
            );
        }

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn opencode_candidates_look_for_the_opencode_name() {
        let candidates = opencode_candidates();
        let names: Vec<String> = candidates
            .iter()
            .filter_map(|path| path.file_name()?.to_str().map(str::to_string))
            .collect();

        assert!(names.iter().all(|name| name == "opencode"));
        assert!(names.iter().any(|name| name == "opencode"));
    }

    #[test]
    fn gui_search_path_puts_login_path_ahead_of_fallbacks() {
        let path = gui_search_path_from(
            Some("/custom/gh-dir:/usr/bin".into()),
            Some("/tmp/home".into()),
            Some("/inherited/bin".into()),
        );
        let parts: Vec<&str> = path.split(':').collect();
        let at = |dir: &str| parts.iter().position(|part| *part == dir).unwrap();
        assert_eq!(parts[0], "/custom/gh-dir");
        assert!(parts.contains(&"/tmp/home/.local/bin"));
        assert!(parts.contains(&"/usr/local/bin"));
        assert!(at("/custom/gh-dir") < at("/inherited/bin"));
        assert!(at("/inherited/bin") < at("/tmp/home/.local/bin"));
        assert!(at("/tmp/home/.local/bin") < at("/home/linuxbrew/.linuxbrew/bin"));
    }

    /// The login read can fail or time out, and the fixed dirs are guesses: a
    /// CLI the user actually installed, on the PATH we were launched with,
    /// has to win over an abandoned `~/.local/bin` one.
    #[test]
    fn inherited_path_beats_fixed_dirs_when_the_login_read_fails() {
        let path = gui_search_path_from(
            None,
            Some("/tmp/home".into()),
            Some("/opt/mise/shims:/usr/bin".into()),
        );
        let parts: Vec<&str> = path.split(':').collect();
        let at = |dir: &str| parts.iter().position(|part| *part == dir).unwrap();
        assert_eq!(parts[0], "/opt/mise/shims");
        assert!(at("/opt/mise/shims") < at("/tmp/home/.local/bin"));
        assert!(at("/tmp/home/.local/bin") < at("/home/linuxbrew/.linuxbrew/bin"));
    }

    #[test]
    fn peeking_the_login_path_never_loads_or_waits_for_it() {
        let cache = Mutex::new(None);
        assert_eq!(peek_login_shell_path(&cache), None);
        assert!(cache.lock().unwrap().is_none());

        *cache.lock().unwrap() = Some(HashMap::from([("PATH".into(), "/login/bin".into())]));
        let held = cache.lock().unwrap();
        assert_eq!(peek_login_shell_path(&cache), None);
        drop(held);
        assert_eq!(peek_login_shell_path(&cache), Some("/login/bin".into()));
    }

    /// LFS repos run `git-lfs` from `status` and `diff`, and a desktop launch
    /// inherits only `/usr/bin:/bin:…`, so the cached path has to add the
    /// fixed dirs, plus the login PATH once it has been read.
    #[test]
    fn cached_gui_search_path_finds_homebrew_tools_from_a_desktop_launch() {
        let path = gui_search_path_from(
            peek_login_shell_path(&Mutex::new(None)),
            Some("/tmp/home".into()),
            Some("/usr/bin:/bin:/usr/sbin:/sbin".into()),
        );
        let parts: Vec<&str> = path.split(':').collect();
        assert_eq!(parts[0], "/usr/bin");
        assert!(parts.contains(&"/usr/sbin"));
        assert!(parts.contains(&"/home/linuxbrew/.linuxbrew/bin"));
        assert!(parts.contains(&"/tmp/home/.local/bin"));

        let cache = Mutex::new(Some(HashMap::from([("PATH".into(), "/login/bin".into())])));
        let path = gui_search_path_from(
            peek_login_shell_path(&cache),
            Some("/tmp/home".into()),
            Some("/inherited/bin".into()),
        );
        let parts: Vec<&str> = path.split(':').collect();
        let at = |dir: &str| parts.iter().position(|part| *part == dir).unwrap();
        assert_eq!(parts[0], "/login/bin");
        assert!(at("/login/bin") < at("/inherited/bin"));
        assert!(at("/inherited/bin") < at("/home/linuxbrew/.linuxbrew/bin"));
    }

    #[test]
    fn resolve_gui_binary_finds_a_binary_on_the_gui_path() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("kernelcode-gui-bin-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("gh");
        std::fs::write(&target, b"#!/bin/sh\n").unwrap();
        std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755)).unwrap();

        let path = gui_search_path_from(Some(dir.to_string_lossy().into_owned()), None, None);
        assert_eq!(which_in_path(&path, "gh"), Some(target));

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Measures the first PATH read after boot with a slow (3 s) login
    /// shell. Each mode runs in a fresh process because the cache fills once
    /// per process. `cargo test login_shell_prewarm_bench -- --ignored
    /// --nocapture`.
    #[test]
    #[ignore]
    fn login_shell_prewarm_bench() {
        use std::os::unix::fs::PermissionsExt;
        use std::time::{SystemTime, UNIX_EPOCH};

        let dir = std::env::temp_dir().join(format!(
            "kernelcode-p8-shell-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let shell = dir.join("slow-shell");
        std::fs::write(&shell, "#!/bin/sh\nsleep 3\nenv\n").unwrap();
        std::fs::set_permissions(&shell, std::fs::Permissions::from_mode(0o755)).unwrap();

        let probe = |mode: &str| -> u128 {
            let output = Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    "--ignored",
                    "harness::tests::login_shell_prewarm_probe",
                    "--nocapture",
                ])
                .env("KERNELCODE_SHELL_PROBE", mode)
                .env("SHELL", &shell)
                .output()
                .expect("run probe");
            let stdout = String::from_utf8_lossy(&output.stdout);
            let line = stdout
                .lines()
                .find(|line| line.starts_with("prewarm-probe"))
                .unwrap_or_else(|| {
                    panic!(
                        "no probe line: {stdout}\n{}",
                        String::from_utf8_lossy(&output.stderr)
                    )
                });
            println!("{line}");
            line.rsplit('=')
                .next()
                .unwrap()
                .trim_end_matches("ms")
                .parse()
                .unwrap()
        };

        let cold = probe("cold");
        let warm = probe("warm");
        let _ = std::fs::remove_dir_all(&dir);
        assert!(
            cold >= 2500,
            "cold read should wait for the slow shell, got {cold}ms"
        );
        assert!(
            warm < 500,
            "prewarmed read should come from the cache, got {warm}ms"
        );
    }

    #[test]
    #[ignore]
    fn login_shell_prewarm_probe() {
        let Ok(mode) = std::env::var("KERNELCODE_SHELL_PROBE") else {
            return;
        };
        if mode == "warm" {
            warm_login_shell_path();
        }
        // Give the background read time to overlap the boot, the way it would
        // between app start and the user's first commit.
        thread::sleep(Duration::from_millis(3200));
        let started = Instant::now();
        let _ = gui_search_path();
        println!(
            "prewarm-probe {mode}: first-path-read={}ms",
            started.elapsed().as_millis()
        );
    }

    #[test]
    fn passwd_identity_resolves_the_current_user() {
        let id = passwd_identity().expect("passwd");
        assert!(!id.user.is_empty());
        assert!(PathBuf::from(&id.home).is_dir());
    }
}

#[cfg(test)]
mod output_batcher_tests {
    use super::*;

    type Batches = Arc<Mutex<Vec<Vec<String>>>>;

    fn collect() -> (mpsc::SyncSender<String>, mpsc::Receiver<()>, Batches) {
        let batches = Arc::new(Mutex::new(Vec::new()));
        let sink = batches.clone();
        let (tx, drained) = spawn_output_batcher(move |batch| sink.lock().unwrap().push(batch));
        (tx, drained, batches)
    }

    #[test]
    fn an_idle_stream_sends_its_first_line_at_once() {
        let (tx, _drained, batches) = collect();
        tx.send("first".into()).unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        while batches.lock().unwrap().is_empty() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(1));
        }
        assert_eq!(*batches.lock().unwrap(), vec![vec!["first".to_string()]]);
    }

    #[test]
    fn a_burst_shares_one_event_and_drains_before_done() {
        let (tx, drained, batches) = collect();
        tx.send("lead".into()).unwrap();
        while batches.lock().unwrap().is_empty() {
            thread::sleep(Duration::from_millis(1));
        }
        for i in 0..100 {
            tx.send(format!("line {i}")).unwrap();
        }
        drop(tx);
        drained.recv_timeout(Duration::from_secs(5)).unwrap();
        let batches = batches.lock().unwrap();
        assert!(batches.len() <= 3, "{} batches", batches.len());
        let lines: Vec<String> = batches.iter().flatten().cloned().collect();
        let expected: Vec<String> = std::iter::once("lead".to_string())
            .chain((0..100).map(|i| format!("line {i}")))
            .collect();
        assert_eq!(lines, expected);
    }

    #[test]
    fn a_large_line_closes_its_batch() {
        let (tx, drained, batches) = collect();
        tx.send("x".repeat(OUTPUT_BATCH_BYTES)).unwrap();
        tx.send("after".into()).unwrap();
        drop(tx);
        drained.recv_timeout(Duration::from_secs(5)).unwrap();
        let batches = batches.lock().unwrap();
        assert_eq!(batches.len(), 2);
        assert_eq!(batches[1], vec!["after".to_string()]);
    }

    struct TimeoutThenData {
        timed_out: bool,
        data: &'static [u8],
        pos: usize,
    }

    impl std::io::Read for TimeoutThenData {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            if !self.timed_out {
                self.timed_out = true;
                return Err(std::io::Error::new(
                    std::io::ErrorKind::TimedOut,
                    "idle stream",
                ));
            }
            let rest = &self.data[self.pos..];
            if rest.is_empty() {
                return Ok(0);
            }
            let size = rest.len().min(buf.len());
            buf[..size].copy_from_slice(&rest[..size]);
            self.pos += size;
            Ok(size)
        }
    }

    struct AlwaysTimeout;

    impl std::io::Read for AlwaysTimeout {
        fn read(&mut self, _buf: &mut [u8]) -> std::io::Result<usize> {
            Err(std::io::Error::new(
                std::io::ErrorKind::TimedOut,
                "idle stream",
            ))
        }
    }

    #[test]
    fn sse_reader_keeps_waiting_after_a_read_timeout() {
        let mut events = Vec::new();
        let dropped = read_sse(
            BufReader::new(TimeoutThenData {
                timed_out: false,
                data: b"data: after-timeout\n\n",
                pos: 0,
            }),
            &AtomicBool::new(false),
            |data| {
                events.push(data);
                true
            },
        );
        assert_eq!(events, vec!["after-timeout".to_string()]);
        assert_eq!(dropped, 0);
    }

    #[test]
    fn sse_reader_returns_when_stop_is_set_during_a_timeout() {
        let stop = Arc::new(AtomicBool::new(false));
        let stopper = Arc::clone(&stop);
        let worker = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(50));
            stopper.store(true, Ordering::SeqCst);
        });
        let dropped = read_sse(BufReader::new(AlwaysTimeout), &stop, |_| true);
        worker.join().unwrap();
        assert_eq!(dropped, 0);
    }

    #[test]
    fn sse_events_split_on_blank_lines() {
        let stream = ": ping\ndata: one\n\ndata: two\ndata: lines\n\n";
        let mut events = Vec::new();
        let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
            events.push(data);
            true
        });
        assert_eq!(events, vec!["one".to_string(), "two\nlines".to_string()]);
        assert_eq!(dropped, 0);
    }

    #[test]
    fn sse_reader_ignores_heartbeat_comments() {
        let stream = ": ping\n: keep-alive\n\n: ping\n\n";
        let mut events = Vec::new();
        let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
            events.push(data);
            true
        });
        assert!(events.is_empty());
        assert_eq!(dropped, 0);
    }

    #[test]
    fn sse_reader_drops_an_oversized_frame_and_keeps_alignment() {
        let huge = "x".repeat(SSE_FRAME_MAX_BYTES + 16);
        let stream = format!("data: {huge}\n\ndata: after\n\n");
        let mut events = Vec::new();
        let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
            events.push(data);
            true
        });
        assert_eq!(dropped, 1);
        assert_eq!(events, vec!["after".to_string()]);
    }

    #[test]
    fn sse_reader_drops_a_line_longer_than_the_line_cap() {
        let cap = SSE_FRAME_MAX_BYTES + 64;
        let huge = "x".repeat(cap + 16);
        let stream = format!("data: {huge}\n\ndata: after\n\n");
        let mut events = Vec::new();
        let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
            events.push(data);
            true
        });
        assert_eq!(dropped, 1);
        assert_eq!(events, vec!["after".to_string()]);
    }

    #[test]
    fn sse_reader_stops_when_the_intake_refuses_a_frame() {
        let stream = "data: one\n\ndata: two\n\ndata: three\n\n";
        let mut events = Vec::new();
        let dropped = read_sse(stream.as_bytes(), &AtomicBool::new(false), |data| {
            events.push(data);
            // The queue is full: the reader must tear the stream down.
            events.len() < 2
        });
        assert_eq!(events, vec!["one".to_string(), "two".to_string()]);
        assert_eq!(dropped, 1);
    }

    #[test]
    fn sse_batcher_refuses_frames_past_its_cap() {
        let (gate_tx, gate_rx) = mpsc::channel::<()>();
        let (tx, drained) = spawn_sse_batcher(move |_batch| {
            // Hold the consumer so the bounded queue fills up.
            let _ = gate_rx.recv();
        });
        assert!(tx.try_send("first".to_string()).is_ok());
        // Let the batcher reach the blocked emit.
        std::thread::sleep(Duration::from_millis(50));
        let mut refused = 0;
        for index in 0..(SSE_QUEUE_CAP + 64) {
            if tx.try_send(format!("frame-{index}")).is_err() {
                refused += 1;
                break;
            }
        }
        assert_eq!(refused, 1);
        let _ = gate_tx.send(());
        drop(tx);
        let _ = drained.recv_timeout(Duration::from_secs(5));
    }
}
