use super::{
    expand_home, is_resolved_harness_binary, mpsc, oversized_line_marker, prepare_child,
    pump_lines, run_output_batcher, spawn_managed, terminate, terminate_all, thread, AppError,
    AppHandle, AppResult, Arc, BufReader, Command, Emitter, HarnessExit, HarnessHost, HarnessLine,
    HarnessLines, LiveChild, Manager, Mutex, State, Stdio, Write, EXIT_EVENT, OUTPUT_DRAIN_WAIT,
    SPAWN_CANCELLED, STDERR_EVENT, STDOUT_EVENT,
};

/// A child that prints faster than the renderer can consume must apply
/// backpressure, not grow an unbounded queue. The reader blocks on `send`
/// once this many lines are pending; it still sees the kill because killing
/// does not need the stdout pipe or the batcher's mutex.
const OUTPUT_QUEUE_CAP: usize = 1024;

/// One stdout line can be a whole JSON event or tool result, but it must not
/// be unbounded. This matches the cap the same transport already applies to
/// an SSE frame (`SSE_FRAME_MAX_BYTES`) and to captured CLI output
/// (`EXEC_OUTPUT_MAX_BYTES`); a larger line is drained and replaced by a
/// visible marker instead of being buffered whole.
const HARNESS_STDOUT_LINE_MAX_BYTES: usize = 1 << 20;

/// Stderr is diagnostic text, not protocol payload. 64 KiB matches the MCP
/// stderr excerpt cap; a longer line is drained and replaced by a marker that
/// the user can see.
const HARNESS_STDERR_LINE_MAX_BYTES: usize = 64 * 1024;

/// Hands `emit` batches of the items sent on the returned channel. After an
/// idle stretch the first item goes out at once; a burst then waits out the
/// rest of the window. The receiver fires once everything sent has gone out.
pub(crate) fn spawn_output_batcher<F>(emit: F) -> (mpsc::SyncSender<String>, mpsc::Receiver<()>)
where
    F: FnMut(Vec<String>) + Send + 'static,
{
    let (tx, rx) = mpsc::sync_channel::<String>(OUTPUT_QUEUE_CAP);
    let (done_tx, done_rx) = mpsc::channel();
    thread::spawn(move || run_output_batcher(rx, done_tx, emit));
    (tx, done_rx)
}

/// Reap the leader, then every descendant it left in its process group,
/// before publishing the exit. The wait thread owns the `Child`, so the leader
/// is reaped here; the group id is still the pid because every harness child is
/// isolated with `process_group(0)`.
///
/// A descendant such as an MCP server or a background shell inherits the
/// harness stdout/stderr. Waiting for the drain or announcing the exit before
/// killing the group would let that descendant hold the pipe open and keep
/// emitting after the session was reported gone. `terminate_all` returns once
/// the group is either gone or SIGKILLed, and is immediate when it is empty.
pub(crate) fn finish_harness_exit(
    child: &mut std::process::Child,
    pid: u32,
    stdout_drained: &mpsc::Receiver<()>,
    host: Option<&HarnessHost>,
    session_id: &str,
    emit_exit: impl FnOnce(&'static str, HarnessExit),
) {
    let code = child.wait().ok().and_then(|status| status.code());
    terminate_all(&[pid]);
    // Deliver the final batched lines before the exit that follows them.
    let _ = stdout_drained.recv_timeout(OUTPUT_DRAIN_WAIT);
    if let Some(host) = host {
        if host.remove_if_pid(session_id, pid).is_some() {
            host.stop_sse(session_id);
        }
    }
    emit_exit(
        EXIT_EVENT,
        HarnessExit {
            session_id: session_id.to_string(),
            code,
            pid,
        },
    );
}

/// Off the main thread: fork/exec, and `apply_gui_env` can wait on the first
/// login-shell read. Callers await this before writing to the child. Kill can
/// still race the fork, so a cancelled spawn must not reinsert the child.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub(crate) fn harness_spawn(
    app: AppHandle,
    host: State<'_, HarnessHost>,
    session_id: String,
    command: String,
    args: Vec<String>,
    cwd: String,
    binary_provider: Option<String>,
    binary_path: Option<String>,
) -> AppResult<u32> {
    let workdir = expand_home(&cwd);
    if !workdir.is_dir() {
        return Err(format!("Working directory does not exist: {}", workdir.display()).into());
    }
    if !is_resolved_harness_binary(&command, binary_provider.as_deref(), binary_path.as_deref()) {
        return Err("harness_spawn: not a resolved harness CLI"
            .to_string()
            .into());
    }

    let _reservation = crate::worktree_lifecycle::reserve_spawn(&workdir)?;
    let (epoch, kill_all, prev) = host.begin_spawn(&session_id);
    if let Some(prev) = prev {
        terminate(prev.pid);
    }

    let mut cmd = Command::new(&command);
    cmd.args(&args)
        .current_dir(&workdir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    prepare_child(&mut cmd);

    crate::control::configure_child(&app, &session_id, &mut cmd);

    let mut child =
        spawn_managed(&mut cmd).map_err(|e| format!("Failed to start {command}: {e}"))?;
    let pid = child.id();

    // Dropping a `Child` does not stop it. These handles were requested above,
    // so a missing one is an invariant break — but returning with `?` here
    // would abandon a running process and its group.
    let stdin = match child.stdin.take() {
        Some(pipe) => pipe,
        None => {
            terminate(pid);
            let _ = child.wait();
            return Err("Failed to open harness stdin".into());
        }
    };
    let stdout = match child.stdout.take() {
        Some(pipe) => pipe,
        None => {
            terminate(pid);
            let _ = child.wait();
            return Err("Failed to open harness stdout".into());
        }
    };
    let stderr = match child.stderr.take() {
        Some(pipe) => pipe,
        None => {
            terminate(pid);
            let _ = child.wait();
            return Err("Failed to open harness stderr".into());
        }
    };

    let live = Arc::new(LiveChild {
        cwd: workdir.clone(),
        stdin: Mutex::new(stdin),
        pid,
        identity: crate::resources::identity(pid),
    });
    if let Some(rejected) = host.install_spawn(session_id.clone(), epoch, kill_all, live) {
        // A kill, or a newer spawn, won the race while this one was forking.
        // Returning `Ok` here would hand the caller a dead pid to store as the
        // session's live child, and this child's stdout would be parsed as the
        // stream that replaced it. Reap it without emitting anything.
        terminate(rejected.pid);
        thread::spawn(move || {
            let _ = child.wait();
        });
        return Err(SPAWN_CANCELLED.to_string().into());
    }

    let stdout_app = app.clone();
    let stdout_id = session_id.clone();
    let (stdout_tx, stdout_drained) = spawn_output_batcher(move |lines| {
        let _ = stdout_app.emit(
            STDOUT_EVENT,
            HarnessLines {
                session_id: stdout_id.clone(),
                lines,
            },
        );
    });
    let stdout_marker = oversized_line_marker("stdout", HARNESS_STDOUT_LINE_MAX_BYTES);
    thread::spawn(move || {
        pump_lines(
            BufReader::new(stdout),
            HARNESS_STDOUT_LINE_MAX_BYTES,
            &stdout_marker,
            |line| stdout_tx.send(line).is_ok(),
        );
    });

    let stderr_app = app.clone();
    let stderr_id = session_id.clone();
    let stderr_marker = oversized_line_marker("stderr", HARNESS_STDERR_LINE_MAX_BYTES);
    thread::spawn(move || {
        pump_lines(
            BufReader::new(stderr),
            HARNESS_STDERR_LINE_MAX_BYTES,
            &stderr_marker,
            |line| {
                let _ = stderr_app.emit(
                    STDERR_EVENT,
                    HarnessLine {
                        session_id: stderr_id.clone(),
                        line,
                    },
                );
                true
            },
        );
    });

    let wait_app = app.clone();
    let wait_id = session_id;
    let wait_pid = pid;
    thread::spawn(move || {
        let host = wait_app.try_state::<HarnessHost>();
        let emit_app = wait_app.clone();
        finish_harness_exit(
            &mut child,
            wait_pid,
            &stdout_drained,
            host.as_deref(),
            &wait_id,
            move |event, exit| {
                let _ = emit_app.emit(event, exit);
            },
        );
    });

    Ok(pid)
}

/// A child that stops draining stdin can block `write_all` for minutes, so the
/// write runs on the blocking pool — never on an async worker or the IPC path,
/// where it would starve `harness_kill` and make the wedged child unrecoverable.
#[tauri::command]
pub(crate) async fn harness_write(
    host: State<'_, HarnessHost>,
    session_id: String,
    line: String,
) -> AppResult<()> {
    let live = host
        .get(&session_id)
        .ok_or_else(|| "Harness process is not running".to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut stdin = live.stdin.lock().unwrap_or_else(|e| e.into_inner());
        stdin
            .write_all(line.as_bytes())
            .and_then(|_| stdin.write_all(b"\n"))
            .and_then(|_| stdin.flush())
            .map_err(|e| format!("Failed to write to harness: {e}"))
    })
    .await
    .map_err(|e| format!("Harness write task failed: {e}"))?
    .map_err(AppError::from)
}

/// `async` dispatch keeps kill executable while a sibling `harness_write` is
/// blocked on a wedged child's stdin.
#[tauri::command(async)]
pub(crate) fn harness_kill(host: State<'_, HarnessHost>, session_id: String) -> AppResult<()> {
    host.stop_sse(&session_id);
    if let Some(live) = host.kill_session(&session_id) {
        terminate(live.pid);
    }
    Ok(())
}

/// `kill_all` waits for the children to die before it returns. Run that
/// blocking wait on the blocking pool: an `async` command body would otherwise
/// stall every task on the async runtime while a TERM-ignoring child escalates.
#[tauri::command]
pub(crate) async fn harness_kill_all(app: AppHandle) -> AppResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(host) = app.try_state::<HarnessHost>() {
            host.kill_all();
        }
    })
    .await
    .map_err(|error| AppError::from(error.to_string()))?;
    Ok(())
}
