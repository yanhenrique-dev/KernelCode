//! Behavior pins for tunnel health detection, the operation allowlist,
//! endpoint validation and the token-free machine projection.

use super::credentials::endpoint;
use super::model::StoredMachine;
use super::transport::{connection_refused, supported_remote_method};

#[test]
fn a_slow_host_does_not_look_like_a_dead_tunnel() {
    use std::{net::TcpListener, thread, time::Duration};
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let server = thread::spawn(move || {
        let (_stream, _) = listener.accept().unwrap();
        thread::sleep(Duration::from_millis(200));
    });
    let error = ureq::get(&url)
        .timeout(Duration::from_millis(50))
        .call()
        .unwrap_err();
    let ureq::Error::Transport(error) = error else {
        panic!("Expected a timeout")
    };
    assert!(!connection_refused(&error));
    server.join().unwrap();
    // A freed ephemeral port can be claimed by another parallel fixture.
    // Exercise ureq's actual wrapped I/O source without that port race.
    let error = ureq::Error::from(std::io::Error::from(std::io::ErrorKind::ConnectionRefused));
    let ureq::Error::Transport(error) = error else {
        panic!("Expected a refused connection")
    };
    assert!(connection_refused(&error));
}

#[test]
fn desktop_forwards_supported_host_operations() {
    for method in [
        "git.branches",
        "git.switch",
        "git.createBranch",
        "git.worktrees",
        "git.worktreeCreate",
        "attachments.upload",
        "attachments.read",
    ] {
        assert!(supported_remote_method(method), "{method}");
    }
    assert!(!supported_remote_method("git.arbitrary"));
}
#[test]
fn endpoints_require_an_encrypted_route_and_no_embedded_secrets() {
    assert_eq!(
        endpoint("http://127.0.0.1:3774/").unwrap(),
        "http://127.0.0.1:3774"
    );
    assert!(endpoint("http://[::1]:3774").is_ok());
    assert!(endpoint("https://host.example").is_ok());
    for url in [
        "http://192.168.1.5:3774",
        "file:///tmp/socket",
        "https://user:secret@host.example",
        "https://host.example/rpc",
        "https://host.example?token=secret",
        "https://host.example#secret",
    ] {
        assert!(endpoint(url).is_err(), "{url}");
    }
}
#[test]
fn public_machine_metadata_never_contains_the_token() {
    let stored = StoredMachine {
        id: "id".into(),
        name: "server".into(),
        endpoint: "https://host.example".into(),
        environment_id: "env".into(),
        token: "secret".into(),
        ssh: None,
    };
    let value = serde_json::to_string(&stored.public()).unwrap();
    assert!(!value.contains("secret"));
    assert!(!value.contains("token"));
}
