use super::{
    expand_home, is_resolved_harness_binary, mpsc, prepare_child, spawn_managed, terminate, thread,
    AppError, AppResult, Command, Duration, Stdio,
};
use std::io::Read;

pub(crate) const EXEC_ALLOWED_ARGS: &[&[&str]] = &[
    &["--version"],
    &["--list-models"],
    &["models", "--verbose"],
    &["models", "--json"],
    &["models"],
    &["status", "--json"],
    &["agent", "list"],
];

// OpenCode 2.x runs as a background service; other providers' CLIs may give
// these subcommands unrelated meanings, so they stay OpenCode-only. The
// service password is deliberately absent: the renderer binds the service
// through `harness_bind_opencode_service` and never reads the secret.
pub(crate) const OPENCODE_EXEC_ALLOWED_ARGS: &[&[&str]] = &[
    &["service", "status"],
    &["service", "start"],
    &["service", "restart"],
];

fn args_match(allowed: &[&str], args: &[String]) -> bool {
    allowed.len() == args.len() && allowed.iter().zip(args).all(|(x, y)| x == y)
}

pub(crate) fn exec_args_allowed(binary_provider: Option<&str>, args: &[String]) -> bool {
    EXEC_ALLOWED_ARGS
        .iter()
        .any(|allowed| args_match(allowed, args))
        || (binary_provider == Some("opencode")
            && OPENCODE_EXEC_ALLOWED_ARGS
                .iter()
                .any(|allowed| args_match(allowed, args)))
}

/// One-shot provider commands: catalog probes and temporary-session cleanup.
#[tauri::command]
pub(crate) async fn harness_exec(
    command: String,
    args: Vec<String>,
    cwd: Option<String>,
    binary_provider: Option<String>,
    binary_path: Option<String>,
) -> AppResult<String> {
    if !exec_args_allowed(binary_provider.as_deref(), &args) {
        return Err("harness_exec: unsupported arguments".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        if !is_resolved_harness_binary(&command, binary_provider.as_deref(), binary_path.as_deref())
        {
            return Err("harness_exec: not a resolved harness CLI"
                .to_string()
                .into());
        }
        exec_capture(&command, &args, cwd.as_deref())
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

pub(crate) fn exec_capture(command: &str, args: &[String], cwd: Option<&str>) -> AppResult<String> {
    let output = exec_output(command, args, cwd, EXEC_TIMEOUT)?;
    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    if output.status.success() || !stdout.trim().is_empty() {
        return Ok(stdout);
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    Err(stderr.trim().to_string().into())
}

pub(crate) const EXEC_TIMEOUT: Duration = Duration::from_secs(15);

/// `wait_with_output()` buffers everything a child writes with no cap. A
/// harness CLI that floods stdout can therefore grow this process without
/// bound. Read at most this many bytes per stream; going over is an error,
/// not a truncated payload that a caller might parse as valid JSON.
pub(crate) const EXEC_OUTPUT_MAX_BYTES: usize = 1 << 20;

fn read_capped<R: Read>(reader: R, cap: usize, stream: &str) -> AppResult<Vec<u8>> {
    let mut bytes = Vec::new();
    reader
        .take(cap as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("Failed to read harness {stream}: {error}"))?;
    if bytes.len() > cap {
        return Err(format!("Harness {stream} exceeded {cap} bytes").into());
    }
    Ok(bytes)
}

pub(crate) fn exec_output(
    command: &str,
    args: &[String],
    cwd: Option<&str>,
    timeout: Duration,
) -> AppResult<std::process::Output> {
    let mut cmd = Command::new(command);
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    prepare_child(&mut cmd);
    if let Some(dir) = cwd {
        let workdir = expand_home(dir);
        if workdir.is_dir() {
            cmd.current_dir(workdir);
        }
    }

    let mut child = spawn_managed(&mut cmd).map_err(|e| format!("Failed to run {command}: {e}"))?;
    let pid = child.id();
    // Both pipes are requested above, so a missing handle is an invariant
    // break. Never `?` here: dropping the `Child` would leave it running.
    let stdout = match child.stdout.take() {
        Some(pipe) => pipe,
        None => {
            terminate(pid);
            let _ = child.wait();
            return Err("Failed to capture harness stdout".into());
        }
    };
    let stderr = match child.stderr.take() {
        Some(pipe) => pipe,
        None => {
            terminate(pid);
            let _ = child.wait();
            return Err("Failed to capture harness stderr".into());
        }
    };

    let (tx, rx) = mpsc::channel();
    let command_label = command.to_string();
    thread::spawn(move || {
        // Read the two pipes concurrently: waiting for EOF on stdout first
        // would deadlock a child that fills stderr while stdout stays open.
        let (out_tx, out_rx) = mpsc::channel();
        let (err_tx, err_rx) = mpsc::channel();
        thread::spawn(move || {
            let _ = out_tx.send(read_capped(stdout, EXEC_OUTPUT_MAX_BYTES, "stdout"));
        });
        thread::spawn(move || {
            let _ = err_tx.send(read_capped(stderr, EXEC_OUTPUT_MAX_BYTES, "stderr"));
        });
        let stdout: AppResult<Vec<u8>> = out_rx
            .recv()
            .unwrap_or_else(|_| Err("Harness stdout reader stopped".into()));
        let stderr: AppResult<Vec<u8>> = err_rx
            .recv()
            .unwrap_or_else(|_| Err("Harness stderr reader stopped".into()));
        let outcome: AppResult<std::process::Output> = (|| {
            let status = child.wait().map_err(|error| error.to_string())?;
            Ok(std::process::Output {
                status,
                stdout: stdout?,
                stderr: stderr?,
            })
        })();
        let outcome = outcome
            .map_err(|error| AppError::from(format!("Failed to run {command_label}: {error}")));
        let _ = tx.send(outcome);
    });

    match rx.recv_timeout(timeout) {
        Ok(Ok(output)) => Ok(output),
        Ok(Err(e)) => Err(e),
        Err(_) => {
            terminate(pid);
            Err(format!("{command} timed out").into())
        }
    }
}

#[cfg(test)]
mod exec_allowlist_tests {
    use super::*;

    fn args(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| (*s).to_string()).collect()
    }

    #[test]
    fn allows_known_catalog_args() {
        for provider in [None, Some("opencode")] {
            assert!(exec_args_allowed(provider, &args(&["--version"])));
            assert!(exec_args_allowed(provider, &args(&["--list-models"])));
            assert!(exec_args_allowed(provider, &args(&["models", "--verbose"])));
            assert!(exec_args_allowed(provider, &args(&["models", "--json"])));
            assert!(exec_args_allowed(provider, &args(&["models"])));
            assert!(exec_args_allowed(provider, &args(&["status", "--json"])));
            assert!(exec_args_allowed(provider, &args(&["agent", "list"])));
        }
    }

    #[test]
    fn allows_service_args_only_for_opencode() {
        for service in [
            &["service", "status"][..],
            &["service", "start"][..],
            &["service", "restart"][..],
        ] {
            assert!(exec_args_allowed(Some("opencode"), &args(service)));
            assert!(!exec_args_allowed(None, &args(service)));
        }
    }

    #[test]
    fn rejects_other_args() {
        for rejected in [
            &[][..],
            &["--help"][..],
            &["--version", "--json"][..],
            &["-c", "id"][..],
            &["agent", "list", "--json"][..],
            &["service", "stop"][..],
            &["service", "get"][..],
            &["service", "get", "password"][..],
            &["service", "status", "--json"][..],
        ] {
            assert!(!exec_args_allowed(Some("opencode"), &args(rejected)));
        }
    }
}
