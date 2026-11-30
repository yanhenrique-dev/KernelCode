//! Shared Git process plumbing: command construction, bounded output reads,
//! and timed metadata lookups used by the read-only commands.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use crate::error::{AppError, AppResult};

/// Any git can start a filter: in an LFS repo `status`, `diff`, `add`, and
/// checkouts all run `git-lfs`, which a Finder launch's bare PATH lacks. The
/// cached search path finds it without waiting on the login shell.
pub(crate) fn git_cmd() -> Command {
    let mut cmd = Command::new("git");
    crate::background_work::configure_child(&mut cmd);
    // A repository can point core.fsmonitor at a program, and `status` then
    // runs it. The app opens repositories it did not create, so the same
    // policy checkpoint/turn.rs applies to its git calls applies here too.
    cmd.args(["-c", "core.fsmonitor=false"]);
    cmd.env("PATH", crate::harness::cached_gui_search_path());
    // The app matches English fragments in git stderr; pin the locale so the
    // same command output is produced on localized systems.
    cmd.env("LC_ALL", "C");
    cmd
}

pub(crate) fn git_cmd_for_args_with_path(
    args: &[&str],
    gui_path: impl FnOnce() -> String,
) -> Command {
    let mut cmd = git_cmd();
    let args = args.strip_prefix(&["--literal-pathspecs"]).unwrap_or(args);
    if matches!(
        args.first().copied(),
        Some("commit" | "push" | "pull" | "fetch" | "clone")
    ) {
        // Signers, hooks, and credential helpers may only be on the login-shell PATH.
        cmd.env("PATH", gui_path());
    }
    cmd
}

pub(crate) fn git_cmd_for_args(args: &[&str]) -> Command {
    git_cmd_for_args_with_path(args, crate::harness::gui_search_path)
}

/// Prepares a git command for `root` with the flags and environment shared by
/// every caller. The base command (`git_cmd()` or `git_cmd_for_args()`) is
/// supplied by the caller, so the PATH policy stays at the call site.
fn prepare_git_command(mut cmd: Command, root: &Path, args: &[&str]) -> Command {
    cmd.arg("--no-pager")
        .arg("-C")
        .arg(root)
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0");
    cmd
}

/// Runs git and keeps the exit code so callers can tell "no match" (1) from a
/// real failure. Any spawn error is returned as an error, never as a code.
pub(crate) fn git_exit_code(root: &Path, args: &[&str]) -> AppResult<i32> {
    let output = prepare_git_command(git_cmd_for_args(args), root, args)
        .output()
        .map_err(|e| e.to_string())?;
    Ok(output.status.code().unwrap_or(-1))
}

pub(crate) fn git_checked(root: &Path, args: &[&str]) -> AppResult<()> {
    let output = prepare_git_command(git_cmd_for_args(args), root, args)
        .output()
        .map_err(|e| e.to_string())?;
    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    let msg = stderr.trim();
    if !msg.is_empty() {
        return Err(msg.to_string().into());
    }
    let msg = stdout.trim();
    if !msg.is_empty() {
        return Err(msg.to_string().into());
    }
    Err(format!("git {} failed", args.join(" ")).into())
}

pub(crate) fn git_blob(root: &Path, spec: &str) -> Option<Vec<u8>> {
    git_output(root, &["cat-file", "-p", spec])
}

pub(crate) fn git_run(root: &Path, args: &[&str]) -> Option<String> {
    git_output(root, args).map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
}

/// Streaming ceiling for `git_output` and `metadata_stdout`. Both can be fed
/// by a repository the app did not create (a blob, a `-z` listing, a commit
/// message); `Command::output()` would buffer that byte-for-byte with no cap.
/// 64 MiB leaves room for the 8 MiB text-file limit plus a large diff listing.
const GIT_OUTPUT_MAX_BYTES: usize = 64 * 1024 * 1024;

pub(crate) fn git_output(root: &Path, args: &[&str]) -> Option<Vec<u8>> {
    let output = git_output_stream(
        prepare_git_command(git_cmd_for_args(args), root, args),
        GIT_OUTPUT_MAX_BYTES,
        None,
        None,
    )?;
    if output.truncated || !git_status_ok(&output.status, args) {
        // A partial listing or blob is worse than no answer: callers would
        // silently truncate a diff or hide changed files.
        return None;
    }
    Some(output.bytes)
}

/// Queued 8 KiB chunks allowed between the git reader and the consumer.
///
/// `max_bytes` caps the buffer being built, not what the reader can run ahead:
/// with an unbounded channel a slow or descheduled consumer lets the reader
/// queue output with no limit at all. A small bound instead lets git's own
/// stdout pipe (64 KiB on Linux) fill and stall the child, so
/// a read now holds `max_bytes` plus this queue, one scratch chunk, and the
/// kernel's pipe — not `max_bytes` alone.
///
/// Cancelling is unaffected: the receiver is dropped on return, which unblocks
/// a reader parked in `send`. A reader parked in `read` instead is a different
/// case, and `stop` explains why that one is left detached.
pub(crate) const GIT_OUTPUT_QUEUE_CHUNKS: usize = 16;

struct StreamedOutput {
    status: std::process::ExitStatus,
    bytes: Vec<u8>,
    truncated: bool,
}

/// Shared bounded stdout reader. `cmd` is built by the caller so the PATH
/// policy (`git_cmd()` vs `git_cmd_for_args()`) stays at the call site. A
/// `deadline` also bounds the post-EOF wait, not just the read: a child that
/// closes stdout and then stalls must not pin the caller forever.
fn git_output_stream(
    mut cmd: Command,
    max_bytes: usize,
    cancel: Option<&AtomicBool>,
    deadline: Option<Instant>,
) -> Option<StreamedOutput> {
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let Some(mut stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return None;
    };
    let (sender, receiver) = mpsc::sync_channel(GIT_OUTPUT_QUEUE_CHUNKS);
    let reader = thread::Builder::new()
        .name("git-output-reader".to_string())
        .spawn(move || {
            let mut chunk = vec![0u8; 8192];
            loop {
                match stdout.read(&mut chunk) {
                    Ok(0) => {
                        let _ = sender.send(Ok(Vec::new()));
                        break;
                    }
                    Ok(read) => {
                        if sender.send(Ok(chunk[..read].to_vec())).is_err() {
                            break;
                        }
                    }
                    Err(error) => {
                        let _ = sender.send(Err(error));
                        break;
                    }
                }
            }
        });
    let mut reader = match reader {
        Ok(reader) => Some(reader),
        Err(_) => {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
    };
    // Every early return kills and waits the child. Dropping the reader handle
    // detaches it: a killed git can leave a descendant holding the pipe, so
    // joining here would re-block a cancelled caller on that unrelated process.
    let stop = |child: &mut std::process::Child, reader: &mut Option<thread::JoinHandle<()>>| {
        let _ = child.kill();
        let status = child.wait().ok();
        reader.take();
        status
    };
    let expired =
        |deadline: Option<Instant>| deadline.is_some_and(|deadline| Instant::now() >= deadline);

    let mut buf = Vec::new();
    loop {
        if cancel.is_some_and(|token| token.load(Ordering::Acquire)) || expired(deadline) {
            let _ = stop(&mut child, &mut reader);
            return None;
        }
        let wait = deadline
            .map(|deadline| deadline.saturating_duration_since(Instant::now()))
            .unwrap_or(Duration::from_millis(100))
            .min(Duration::from_millis(100));
        match receiver.recv_timeout(wait) {
            Ok(Ok(chunk)) if chunk.is_empty() => break,
            Ok(Ok(chunk)) => {
                let remaining = max_bytes.saturating_sub(buf.len());
                if chunk.len() > remaining {
                    let status = stop(&mut child, &mut reader);
                    buf.extend_from_slice(&chunk[..remaining]);
                    return status.map(|status| StreamedOutput {
                        status,
                        bytes: buf,
                        truncated: true,
                    });
                }
                buf.extend_from_slice(&chunk);
            }
            Ok(Err(_)) => {
                let _ = stop(&mut child, &mut reader);
                return None;
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if cancel.is_some_and(|token| token.load(Ordering::Acquire)) || expired(deadline) {
                    let _ = stop(&mut child, &mut reader);
                    return None;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                let _ = stop(&mut child, &mut reader);
                return None;
            }
        }
    }
    let _ = reader.take().map(thread::JoinHandle::join);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                return Some(StreamedOutput {
                    status,
                    bytes: buf,
                    truncated: false,
                })
            }
            Ok(None) if !expired(deadline) => thread::sleep(Duration::from_millis(1)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
}

pub(crate) fn git_output_capped(
    root: &Path,
    args: &[&str],
    max_bytes: usize,
    cancel: Option<&AtomicBool>,
) -> Option<(Vec<u8>, bool)> {
    let output = git_output_stream(
        prepare_git_command(git_cmd(), root, args),
        max_bytes,
        cancel,
        None,
    )?;
    if output.truncated {
        return Some((output.bytes, true));
    }
    if !git_status_ok(&output.status, args) {
        return None;
    }
    Some((output.bytes, false))
}

pub(crate) fn git_status_ok(status: &std::process::ExitStatus, args: &[&str]) -> bool {
    status.success()
        || (status.code() == Some(1) && matches!(args.first().copied(), Some("diff" | "grep")))
}

const GIT_METADATA_TIMEOUT: Duration = Duration::from_secs(5);

/// Metadata lookups have tiny, bounded answers. The cap stops a hostile
/// repository's oversized commit message from allocating without limit while
/// the 5 s deadline is still running.
const GIT_METADATA_MAX_BYTES: usize = 8 * 1024 * 1024;

pub(crate) fn git_stdout(root: &Path, args: &[&str]) -> Option<String> {
    let (status, stdout) = metadata_stdout(
        prepare_git_command(git_cmd(), root, args),
        GIT_METADATA_TIMEOUT,
    )?;
    if !status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&stdout).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

/// Whether the current branch tracks an upstream. Push and sync choose between
/// a plain push and `push -u` on this answer, so a lookup that timed out or
/// could not run is an error here, never "no upstream": guessing would rewrite
/// the branch's tracking and skip its pull.
pub(crate) fn git_has_upstream(root: &Path) -> AppResult<bool> {
    let (status, stdout) = metadata_stdout(
        prepare_git_command(
            git_cmd(),
            root,
            &["rev-parse", "--abbrev-ref", "@{upstream}"],
        ),
        GIT_METADATA_TIMEOUT,
    )
    .ok_or_else(|| AppError::from("Git did not answer in time. Try again."))?;
    Ok(status.success() && !String::from_utf8_lossy(&stdout).trim().is_empty())
}

/// Read-only metadata must release its worker when Git waits on folder access
/// or a stalled filesystem. The shared bounded reader drains stdout, applies
/// one deadline to both the read and the post-EOF wait, and kills the child on
/// every early return. Mutating Git operations retain their existing lifetime.
fn metadata_stdout(
    command: Command,
    timeout: Duration,
) -> Option<(std::process::ExitStatus, Vec<u8>)> {
    let output = git_output_stream(
        command,
        GIT_METADATA_MAX_BYTES,
        None,
        Some(Instant::now() + timeout),
    )?;
    Some((output.status, output.bytes))
}
