//! Behavior pins for the SSH target validation, transport, scripts and
//! tunnel lifecycle.

use std::net::TcpStream;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use super::auth::Job;
use super::lifecycle::{device_name, Slot, Tunnel, TunnelLease, Tunnels};
use super::model::{validate_target, SshTarget};
use super::scripts::{bootstrap_script, pairing_script, shell_quote, upgrade_script};
use super::transport::{
    capture, command, parse_platform, run_remote_command, run_script_with_command, HostPlatform,
    PLATFORM_PROBE,
};

#[test]
fn capture_keeps_the_tail_where_the_json_reply_lives() {
    let mut input = "chatty login banner\n".repeat(8_000).into_bytes();
    input.extend_from_slice(b"KERNELCODE_PLATFORM Linux\n");
    let output = capture(std::io::Cursor::new(input)).join().unwrap();
    assert!(output.len() <= 64 * 1024);
    let text = String::from_utf8_lossy(&output);
    assert!(text.ends_with("KERNELCODE_PLATFORM Linux\n"));
    assert!(!text.starts_with("chatty login banner"));
}

#[test]
fn the_host_package_comes_from_this_repository() {
    let script = bootstrap_script(HostPlatform);
    let repository = env!("CARGO_PKG_REPOSITORY");
    assert!(
        script.contains(&format!("{repository}/releases/download/v")),
        "bootstrap must download from {repository}: {script}"
    );
    assert!(!script.contains("hardbeat920"));
}

#[test]
fn stale_requests_cannot_invalidate_a_newer_tunnel() {
    let tunnels = Tunnels::default();
    let slot = |generation| {
        Arc::new(Mutex::new(Slot {
            tunnel: None,
            failure: Some((Instant::now(), "keep".into())),
            generation,
        }))
    };
    let old = slot(1);
    tunnels.slots().insert("host".into(), old.clone());
    let old_lease = TunnelLease {
        endpoint: String::new(),
        slot: old,
        generation: 1,
    };
    let newer = slot(2);
    tunnels.slots().insert("host".into(), newer.clone());
    tunnels.invalidate("host", &old_lease);
    assert!(newer.lock().unwrap().failure.is_some());
    let stale_lease = TunnelLease {
        endpoint: String::new(),
        slot: newer.clone(),
        generation: 1,
    };
    tunnels.invalidate("host", &stale_lease);
    assert!(newer.lock().unwrap().failure.is_some());
    tunnels.invalidate(
        "host",
        &TunnelLease {
            generation: 2,
            ..stale_lease
        },
    );
    assert!(newer.lock().unwrap().failure.is_none());
}
// scripts/test-remote-ssh.py creates an isolated sshd, host and keypair.
// This test uses the production tunnel lifecycle and shell transport.
#[test]
#[ignore = "requires the isolated loopback SSH fixture"]
fn loopback_transport_preserves_host_and_reconnects() {
    let required = |key| std::env::var(key).expect("Run scripts/test-remote-ssh.py");
    let target = SshTarget {
        target: required("KERNELCODE_TEST_SSH_TARGET"),
        port: Some(required("KERNELCODE_TEST_SSH_PORT").parse().unwrap()),
        remote_port: required("KERNELCODE_TEST_HOST_PORT").parse().unwrap(),
    };
    let make_command = || {
        let mut command = command(&target, false);
        command.args([
            "-F",
            "/dev/null",
            "-i",
            &required("KERNELCODE_TEST_SSH_KEY"),
            "-o",
            "IdentitiesOnly=yes",
            "-o",
            &format!(
                "UserKnownHostsFile={}",
                required("KERNELCODE_TEST_KNOWN_HOSTS")
            ),
        ]);
        command
    };
    let job = Job::new();
    let askpass = job.askpass().unwrap();
    let detected = run_remote_command(
        &target,
        String::new(),
        &job,
        &askpass,
        make_command(),
        PLATFORM_PROBE,
    )
    .unwrap();
    assert_eq!(parse_platform(&detected).unwrap(), HostPlatform);
    let output = run_script_with_command(
        &target,
        "printf 'remote-script-ok\\n'\n".into(),
        &job,
        &askpass,
        make_command(),
    )
    .unwrap();
    assert_eq!(output.trim(), "remote-script-ok");
    let environment = required("KERNELCODE_TEST_ENVIRONMENT");
    for _ in 0..2 {
        let tunnel = Tunnel::start_with_command(&target, None, None, make_command()).unwrap();
        let response = ureq::post(&format!("http://127.0.0.1:{}/rpc", tunnel.port))
            .set(
                "Authorization",
                &format!("Bearer {}", required("KERNELCODE_TEST_TOKEN")),
            )
            .send_string(r#"{"version":1,"method":"environment.describe"}"#)
            .unwrap();
        let value: serde_json::Value = serde_json::from_reader(response.into_reader()).unwrap();
        assert_eq!(value["result"]["environmentId"], environment);
        drop(tunnel);
        // A client disappearing must not kill the independently owned host.
        assert!(TcpStream::connect(("127.0.0.1", target.remote_port)).is_ok());
    }
}
#[test]
fn ssh_targets_cannot_inject_options_or_shell_commands() {
    for target in [
        "home",
        "me@mac-mini.local",
        "user@192.168.1.4",
        "user@[::1]",
    ] {
        assert!(validate_target(target, None).is_ok());
    }
    for target in [
        "",
        "-oProxyCommand=bad",
        "host;touch /tmp/x",
        "host\nname",
        "$(whoami)",
        "user@host command",
        "host/../../x",
        "ssh://user@host",
        "a@b@c",
    ] {
        assert!(validate_target(target, None).is_err(), "{target}");
    }
    assert!(validate_target("host", Some(0)).is_err());
    assert_eq!(shell_quote("a'b"), "'a'\\''b'");
}
#[test]
fn bootstrap_is_versioned_and_only_explicit_upgrade_restarts_the_host() {
    let script = bootstrap_script(HostPlatform);
    assert!(!script.contains('\r'));
    assert!(!script.contains("@@"));
    assert!(script.contains("--proto '=https'"));
    assert!(script.contains("checksum mismatch"));
    assert!(script.contains("\"$FORCE_UPGRADE\" = 1"));
    assert!(script.contains("service uninstall"));
    assert!(upgrade_script(HostPlatform, 3774).starts_with("KERNELCODE_HOST_FORCE_UPGRADE=1"));
    assert!(!upgrade_script(HostPlatform, 3774).contains('\r'));
}
#[test]
fn remote_platform_probe_requires_a_unix_shell() {
    assert_eq!(
        parse_platform("KERNELCODE_PLATFORM\n").unwrap(),
        HostPlatform
    );
    assert!(parse_platform("unrecognized shell")
        .unwrap_err()
        .to_string()
        .contains("Unix shell"));
}
#[test]
fn device_names_are_bounded_single_lines() {
    let name = device_name();
    assert!(name.starts_with("KernelCode"));
    assert!(name.chars().count() <= 100);
    assert!(!name.chars().any(char::is_control));
}
#[test]
fn answers_must_match_the_current_prompt() {
    let job = Job::new();
    assert!(job.answer("old", "yes".into()).is_err());
    let waiter = job.clone();
    let thread = std::thread::spawn(move || waiter.prompt("Trust this host?".into(), true));
    while job.view().prompt.is_none() {
        std::thread::sleep(Duration::from_millis(5));
    }
    let prompt = job.view().prompt.unwrap();
    assert!(job.answer(&prompt.id, "arbitrary".into()).is_err());
    job.answer(&prompt.id, "yes".into()).unwrap();
    assert_eq!(thread.join().unwrap(), Some("yes".into()));
    assert!(job.answer(&prompt.id, "yes".into()).is_err());
}

#[test]
fn bootstrap_uses_only_the_new_launcher_and_artifact() {
    let script = bootstrap_script(HostPlatform);
    assert!(script.contains("Linux) OS=linux"));
    assert!(script.contains("FILE=\"kernelcode-host-$OS-$ARCH.tar.gz\""));
    assert!(script.contains("ENTRY=\"$BASE/bin/kernelcode-host\""));
    assert!(script.contains("exec \"\\$RUNTIME/kernelcode-host\" \"\\$@\""));
    assert!(script.contains("checksum mismatch"));
    assert!(script.contains("--version"));
}

#[test]
fn pairing_uses_only_the_new_launcher() {
    let script = pairing_script(HostPlatform, "lab");
    assert!(script.contains("$HOME/.kernelcode-host/bin/kernelcode-host"));
    assert!(script.contains("pair --name 'lab' --json"));
}
