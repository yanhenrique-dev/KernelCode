//! OpenSSH process setup and remote command execution.

use crate::error::AppResult;
use crate::ssh_askpass::Askpass;
use std::io::{Read, Write};
use std::process::{Command, Stdio};
use std::sync::{atomic::Ordering, Arc};
use std::time::{Duration, Instant};

use super::auth::Job;
use super::model::SshTarget;

pub(super) fn command(target: &SshTarget, interactive: bool) -> Command {
    let mut command = Command::new("ssh");
    command.args([
        "-T",
        "-o",
        "ConnectTimeout=15",
        "-o",
        "ConnectionAttempts=1",
        "-o",
        "ServerAliveInterval=15",
        "-o",
        "ServerAliveCountMax=3",
        "-o",
        "ForwardAgent=no",
        "-o",
        "ForwardX11=no",
        "-o",
        "ControlMaster=no",
        "-o",
        "ControlPath=none",
        "-o",
        "PermitLocalCommand=no",
        "-o",
        "ExitOnForwardFailure=yes",
        "-o",
        "StrictHostKeyChecking=ask",
        "-o",
        "NumberOfPasswordPrompts=3",
        "-o",
        "ForkAfterAuthentication=no",
    ]);
    command.args([
        "-o",
        if interactive {
            "BatchMode=no"
        } else {
            "BatchMode=yes"
        },
    ]);
    if let Some(port) = target.port {
        command.args(["-p", &port.to_string()]);
    }
    command
        .env("LC_ALL", "C")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

pub(super) fn capture(mut reader: impl Read + Send + 'static) -> std::thread::JoinHandle<Vec<u8>> {
    std::thread::spawn(move || {
        let mut output = Vec::new();
        let mut buffer = [0; 4096];
        while let Ok(count) = reader.read(&mut buffer) {
            if count == 0 {
                break;
            }
            const LIMIT: usize = 64 * 1024;
            if count >= LIMIT {
                output.clear();
                output.extend_from_slice(&buffer[count - LIMIT..count]);
                continue;
            }
            let overflow = output.len().saturating_add(count).saturating_sub(LIMIT);
            if overflow > 0 {
                output.drain(..overflow);
            }
            output.extend_from_slice(&buffer[..count]);
        }
        output
    })
}

/// Marker returned only after the remote shell answered the Unix probe.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HostPlatform;

pub(super) const PLATFORM_PROBE: &[&str] = &["echo", "KERNELCODE_PLATFORM"];

pub(super) fn parse_platform(output: &str) -> AppResult<HostPlatform> {
    if !output.contains("KERNELCODE_PLATFORM") {
        return Err(
            "Could not identify a Unix shell on the remote host. KernelCode Host requires Linux."
                .into(),
        );
    }
    Ok(HostPlatform)
}

pub fn detect_platform(
    target: &SshTarget,
    job: &Arc<Job>,
    askpass: &Askpass,
) -> AppResult<HostPlatform> {
    job.message("Checking the remote machine…");
    let output = run_remote_command(
        target,
        String::new(),
        job,
        askpass,
        command(target, true),
        PLATFORM_PROBE,
    )?;
    parse_platform(&output)
}

pub fn run_script(
    target: &SshTarget,
    _platform: HostPlatform,
    script: String,
    job: &Arc<Job>,
    askpass: &Askpass,
) -> AppResult<String> {
    run_script_with_command(target, script, job, askpass, command(target, true))
}

pub(super) fn run_script_with_command(
    target: &SshTarget,
    script: String,
    job: &Arc<Job>,
    askpass: &Askpass,
    command: Command,
) -> AppResult<String> {
    run_remote_command(target, script, job, askpass, command, &["sh", "-l", "-s"])
}

pub(super) fn run_remote_command(
    target: &SshTarget,
    script: String,
    job: &Arc<Job>,
    askpass: &Askpass,
    mut command: Command,
    remote: &[&str],
) -> AppResult<String> {
    if job.cancelled.load(Ordering::Relaxed) {
        return Err("Connection cancelled".into());
    }
    askpass.configure(&mut command)?;
    command.args(["--", &target.target]).args(remote);
    let mut child = command
        .spawn()
        .map_err(|e| format!("Could not start OpenSSH: {e}"))?;
    // Own the child on every exit path: a `?` on a missing pipe used to drop
    // the `Child` and leave a running ssh process (R9.4).
    let (stdout, stderr, mut stdin) =
        match (child.stdout.take(), child.stderr.take(), child.stdin.take()) {
            (Some(stdout), Some(stderr), Some(stdin)) => (stdout, stderr, stdin),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("OpenSSH did not provide the required pipes".into());
            }
        };
    let stdout = capture(stdout);
    let stderr = capture(stderr);
    let writer = std::thread::spawn(move || stdin.write_all(script.as_bytes()));
    let deadline = Instant::now() + Duration::from_secs(300);
    let result = loop {
        if job.cancelled.load(Ordering::Relaxed) || Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            break Err(if job.cancelled.load(Ordering::Relaxed) {
                "Connection cancelled"
            } else {
                "SSH setup timed out. Check the host's network connection and try again."
            }
            .to_string());
        }
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status.success()),
            Ok(None) => std::thread::sleep(Duration::from_millis(50)),
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                break Err(error.to_string());
            }
        }
    };
    let _ = writer.join();
    let output = String::from_utf8_lossy(&stdout.join().unwrap_or_default()).to_string();
    let errors = String::from_utf8_lossy(&stderr.join().unwrap_or_default()).to_string();
    if !result? {
        return Err(format!(
            "SSH setup failed: {}",
            errors.trim().chars().take(4000).collect::<String>()
        )
        .into());
    }
    Ok(output)
}
