use super::{
    expand_home, mpsc, prepare_child, read_bounded_line, resolve_harness_binary_default,
    resolve_harness_binary_override, spawn_managed, terminate, thread, AppError, AppResult,
    BoundedLine, BufReader, Command, Duration, HarnessHost, Instant, PathBuf, State, Stdio,
};
use std::io::Read;

/// The authorization URL is a single short line; a CLI that prints an
/// unterminated giant line must not grow this process without bound.
const MCP_LINE_MAX_BYTES: usize = 64 * 1024;
/// Error output is only rendered when the CLI fails; keep a bounded excerpt.
const MCP_STDERR_MAX_BYTES: usize = 64 * 1024;

/// Drain `reader` to EOF (so the child never blocks on a full pipe) while
/// keeping at most `cap` bytes for the error message.
fn drain_bounded_text<R: Read>(mut reader: R, cap: usize) -> String {
    let mut bytes = Vec::new();
    let mut buffer = [0u8; 8192];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(read) => {
                let space = cap.saturating_sub(bytes.len());
                if space > 0 {
                    bytes.extend_from_slice(&buffer[..read.min(space)]);
                }
            }
        }
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

pub(crate) fn resolve_mcp_binary(binary_path: Option<&str>) -> AppResult<PathBuf> {
    match binary_path {
        Some(path) => resolve_harness_binary_override("opencode", path),
        None => resolve_harness_binary_default("opencode")
            .ok_or("opencode CLI not found")
            .map_err(AppError::from),
    }
}

/// The authorization URL `opencode mcp auth` prints when stdout is a pipe.
/// The CLI only launches a browser on a TTY, so this is the app's only way to
/// keep the flow from stalling behind an invisible prompt.
pub(crate) fn extract_first_url(line: &str) -> Option<String> {
    let start = line.find("https://").or_else(|| line.find("http://"))?;
    let url: String = line[start..]
        .chars()
        .take_while(|c| !c.is_whitespace() && *c != '\u{1b}')
        .collect();
    (!url.is_empty()).then_some(url)
}

/// Runs `opencode mcp auth <name>`, opening the authorization URL the CLI
/// prints. Waits for the CLI to see the OAuth callback and exit.
pub(crate) fn mcp_auth_command(
    binary: PathBuf,
    cwd: String,
    name: String,
    timeout: Duration,
    open_url: impl Fn(&str) -> AppResult<()>,
) -> AppResult<()> {
    let workdir = expand_home(&cwd);
    if !workdir.is_dir() {
        return Err("Project directory does not exist".into());
    }
    let mut cmd = Command::new(&binary);
    cmd.args(["mcp", "auth", &name])
        .current_dir(&workdir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    prepare_child(&mut cmd);
    let mut child =
        spawn_managed(&mut cmd).map_err(|e| format!("Failed to run {}: {e}", binary.display()))?;
    let pid = child.id();
    // The pipe was requested above; a missing handle is an invariant break,
    // but `?` would drop the `Child` and abandon a running auth CLI.
    let stdout = match child.stdout.take() {
        Some(pipe) => pipe,
        None => {
            terminate(pid);
            let _ = child.wait();
            return Err("Failed to read opencode output".into());
        }
    };
    let stderr = child.stderr.take();
    let (lines_tx, lines_rx) = mpsc::channel();
    thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        loop {
            match read_bounded_line(&mut reader, MCP_LINE_MAX_BYTES) {
                BoundedLine::Line(bytes) => {
                    if lines_tx
                        .send(String::from_utf8_lossy(&bytes).into_owned())
                        .is_err()
                    {
                        break;
                    }
                }
                BoundedLine::TooLong | BoundedLine::TimedOut => continue,
                BoundedLine::Eof | BoundedLine::Failed => break,
            }
        }
    });
    let stderr_reader = stderr
        .map(|stderr| thread::spawn(move || drain_bounded_text(stderr, MCP_STDERR_MAX_BYTES)));
    let deadline = Instant::now() + timeout;
    let mut opened = false;
    let timed_out = loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            break true;
        }
        match lines_rx.recv_timeout(remaining) {
            Ok(line) => {
                if !opened {
                    if let Some(url) = extract_first_url(&line) {
                        opened = true;
                        if let Err(error) = open_url(&url) {
                            terminate(pid);
                            let _ = child.wait();
                            return Err(error);
                        }
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => break true,
            Err(mpsc::RecvTimeoutError::Disconnected) => break false,
        }
    };
    if timed_out {
        terminate(pid);
        let _ = child.wait();
        return Err(format!("{} mcp auth timed out", binary.display()).into());
    }
    // Reap the CLI before joining the stderr reader: a grandchild can hold
    // the pipe open past the CLI's exit, and joining first would hang even
    // though the process we are waiting for is already gone.
    let status = child.wait().map_err(|e| e.to_string())?;
    let stderr = stderr_reader
        .map(|reader| reader.join().unwrap_or_default())
        .unwrap_or_default();
    if status.success() {
        return Ok(());
    }
    Err(stderr.trim().to_string().into())
}

#[tauri::command]
pub(crate) async fn mcp_provider_login(
    host: State<'_, HarnessHost>,
    cwd: String,
    provider: String,
    name: String,
) -> AppResult<()> {
    let name = name.trim().to_owned();
    // A leading dash would be parsed as an option by `opencode mcp auth`.
    if name.is_empty() || name.starts_with('-') || name.chars().any(char::is_control) {
        return Err("Invalid MCP server name".into());
    }
    let binary_path = host.runtime_binary_path(&provider);
    tauri::async_runtime::spawn_blocking(move || {
        if provider != "opencode" {
            return Err("Unsupported MCP provider".into());
        }
        let binary = resolve_mcp_binary(binary_path.as_deref())?;
        mcp_auth_command(binary, cwd, name, Duration::from_secs(300), |url| {
            open::that(url).map_err(|error| {
                AppError::from(format!("Could not open the browser ({error}). Open: {url}"))
            })
        })?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod mcp_auth_tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    #[test]
    fn extracts_the_authorization_url_from_cli_output() {
        let line = "●  https://mcp.sentry.dev/oauth/authorize?response_type=code&x=1\n";
        assert_eq!(
            extract_first_url(line).as_deref(),
            Some("https://mcp.sentry.dev/oauth/authorize?response_type=code&x=1")
        );
        assert_eq!(
            extract_first_url("prefix http://127.0.0.1:45683/callback\u{1b}[0m"),
            Some("http://127.0.0.1:45683/callback".to_string())
        );
        assert_eq!(extract_first_url("no url in this line"), None);
        assert_eq!(extract_first_url(""), None);
    }

    #[cfg(unix)]
    fn fake_cli(script: &str) -> (PathBuf, PathBuf) {
        use std::os::unix::fs::PermissionsExt;

        let root =
            std::env::temp_dir().join(format!("kernelcode-mcp-auth-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let binary = root.join("fake-opencode");
        std::fs::write(&binary, script).unwrap();
        std::fs::set_permissions(&binary, std::fs::Permissions::from_mode(0o755)).unwrap();
        (root, binary)
    }

    #[cfg(unix)]
    #[test]
    fn mcp_auth_opens_the_printed_url_and_waits_for_exit() {
        let (root, binary) =
            fake_cli("#!/bin/sh\necho '●  https://example.com/authorize?x=1'\nsleep 0.2\nexit 0\n");
        let opened = Arc::new(Mutex::new(Vec::new()));
        let sink = opened.clone();
        let result = mcp_auth_command(
            binary,
            root.to_string_lossy().into_owned(),
            "server".to_string(),
            Duration::from_secs(10),
            move |url| {
                sink.lock().unwrap().push(url.to_string());
                Ok(())
            },
        );
        std::fs::remove_dir_all(root).unwrap();
        result.unwrap();
        assert_eq!(
            opened.lock().unwrap().as_slice(),
            ["https://example.com/authorize?x=1"]
        );
    }

    #[cfg(unix)]
    #[test]
    fn mcp_auth_reports_cli_failure_output() {
        let (root, binary) = fake_cli("#!/bin/sh\necho 'authorization denied' >&2\nexit 3\n");
        let result = mcp_auth_command(
            binary,
            root.to_string_lossy().into_owned(),
            "server".to_string(),
            Duration::from_secs(10),
            |_| Ok(()),
        );
        std::fs::remove_dir_all(root).unwrap();
        assert_eq!(result, Err("authorization denied".into()));
    }

    #[cfg(unix)]
    #[test]
    fn mcp_auth_times_out_when_the_callback_never_lands() {
        let (root, binary) =
            fake_cli("#!/bin/sh\necho '●  https://example.com/authorize'\nsleep 5\n");
        let result = mcp_auth_command(
            binary,
            root.to_string_lossy().into_owned(),
            "server".to_string(),
            Duration::from_millis(200),
            |_| Ok(()),
        );
        std::fs::remove_dir_all(root).unwrap();
        assert!(result.is_err());
        assert!(result.unwrap_err().to_string().contains("timed out"));
    }
}
