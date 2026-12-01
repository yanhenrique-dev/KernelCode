//! Tests pinning the Discord Rich Presence behavior and IPC framing.

use super::activity::{activity_json, sanitize_activity, MAX_FIELD_CHARS};
use super::protocol::{frame, handshake_payload, set_activity_payload};
#[cfg(unix)]
use super::transport;
#[cfg(unix)]
use super::worker;
use super::{DiscordPresence, PresenceActivity, PresenceStatus, DISCORD_APP_ID};
use serde_json::Value;
#[cfg(unix)]
use std::io::Write;
#[cfg(unix)]
use std::sync::mpsc;
#[cfg(unix)]
use std::sync::{Arc, Mutex};
#[cfg(unix)]
use std::thread;
#[cfg(unix)]
use std::time::{Duration, Instant};

#[test]
fn frames_carry_the_opcode_and_a_little_endian_length() {
    let framed = frame(0, b"{}");
    assert_eq!(&framed[..4], &0u32.to_le_bytes());
    assert_eq!(&framed[4..8], &2u32.to_le_bytes());
    assert_eq!(&framed[8..], b"{}");
}

#[test]
fn handshake_names_the_public_app_id() {
    let payload: Value = serde_json::from_str(&handshake_payload(DISCORD_APP_ID)).unwrap();
    assert_eq!(payload["v"], 1);
    assert_eq!(payload["client_id"], DISCORD_APP_ID);
}

#[test]
fn activity_json_omits_missing_fields_and_keeps_the_asset() {
    let activity = PresenceActivity {
        details: "Trabalhando".into(),
        state: Some("Em uma sessão".into()),
        started_at: Some(1_700_000_000_000),
    };
    let value = activity_json(&activity);
    assert_eq!(value["details"], "Trabalhando");
    assert_eq!(value["state"], "Em uma sessão");
    assert_eq!(value["timestamps"]["start"], 1_700_000_000_000i64);
    assert_eq!(value["assets"]["large_image"], "logo");
    assert_eq!(value["type"], 3, "watching, not playing");

    let minimal = activity_json(&PresenceActivity {
        details: "KernelCode".into(),
        state: None,
        started_at: None,
    });
    assert!(minimal.get("state").is_none());
    assert!(minimal.get("timestamps").is_none());
}

#[test]
fn a_clear_sends_a_null_activity() {
    let payload: Value = serde_json::from_str(&set_activity_payload(7, None, "n1")).unwrap();
    assert_eq!(payload["cmd"], "SET_ACTIVITY");
    assert_eq!(payload["args"]["pid"], 7);
    assert!(payload["args"]["activity"].is_null());
}

#[test]
fn validation_trims_and_drops_empty_activities() {
    assert!(sanitize_activity(PresenceActivity::default()).is_none());
    let cleaned = sanitize_activity(PresenceActivity {
        details: "  Trabalhando\n em  algo  ".into(),
        state: Some("   ".into()),
        started_at: Some(0),
    })
    .unwrap();
    assert_eq!(cleaned.details, "Trabalhando em algo");
    assert!(cleaned.state.is_none());
    assert!(cleaned.started_at.is_none());

    let long = sanitize_activity(PresenceActivity {
        details: "x".repeat(500),
        state: None,
        started_at: None,
    })
    .unwrap();
    assert_eq!(long.details.chars().count(), MAX_FIELD_CHARS);
}

#[cfg(unix)]
#[test]
fn a_rejected_activity_reaches_the_caller() {
    use std::os::unix::net::UnixStream;

    let (mut server, mut client) = UnixStream::pair().unwrap();
    let writer = thread::spawn(move || {
        server
                .write_all(&frame(
                    1,
                    br#"{"cmd":"SET_ACTIVITY","evt":"ERROR","data":{"code":4000,"message":"Invalid Asset"}}"#,
                ))
                .unwrap();
    });

    let error = transport::read_reply_error(&mut client).expect("error frame");
    assert_eq!(error, "Invalid Asset (4000)");
    writer.join().unwrap();
}

#[cfg(unix)]
#[test]
fn a_normal_command_reply_is_not_an_error() {
    use std::os::unix::net::UnixStream;

    let (mut server, mut client) = UnixStream::pair().unwrap();
    let writer = thread::spawn(move || {
        server
            .write_all(&frame(1, br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#))
            .unwrap();
    });

    assert!(transport::read_reply_error(&mut client).is_none());
    writer.join().unwrap();
}

#[cfg(unix)]
#[test]
fn speaks_the_discord_ipc_protocol() {
    use std::os::unix::net::UnixListener;
    use std::thread;

    let (dir, path) = transport::temp_socket("protocol");
    let listener = UnixListener::bind(&path).unwrap();
    let server = thread::spawn(move || {
        let (mut connection, _) = listener.accept().unwrap();
        let handshake = transport::read_frame_with_opcode(&mut connection)
            .unwrap()
            .1;
        // A READY reply with the local user, read from the handshake.
        connection
                .write_all(&frame(
                    1,
                    br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"123","username":"nick","global_name":"Nick","avatar":"abc"}}}"#,
                ))
                .unwrap();
        let activity = transport::read_frame_with_opcode(&mut connection)
            .unwrap()
            .1;
        (handshake, activity)
    });

    let (mut client, found_user) = transport::open_stream_at(&[path]).expect("connect");
    let user = found_user.expect("READY carries the user");
    assert_eq!(user.username, "nick");
    assert_eq!(user.global_name.as_deref(), Some("Nick"));
    let activity = PresenceActivity {
        details: "Trabalhando".into(),
        state: Some("Ocioso".into()),
        started_at: None,
    };
    client
        .write_all(&frame(
            1,
            set_activity_payload(42, Some(&activity), "n1").as_bytes(),
        ))
        .unwrap();

    let (handshake, payload) = server.join().unwrap();
    let handshake: Value = serde_json::from_slice(&handshake).unwrap();
    assert_eq!(handshake["client_id"], DISCORD_APP_ID);
    let payload: Value = serde_json::from_slice(&payload).unwrap();
    assert_eq!(payload["cmd"], "SET_ACTIVITY");
    assert_eq!(payload["args"]["pid"], 42);
    assert_eq!(payload["args"]["activity"]["details"], "Trabalhando");
    assert_eq!(payload["args"]["activity"]["state"], "Ocioso");
    drop(client);
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn connect_reports_a_missing_discord_without_panicking() {
    let (dir, path) = transport::temp_socket("missing");
    assert!(transport::open_stream_at(&[path]).is_err());
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn ping_is_answered_with_pong_and_the_reply_still_read() {
    use std::os::unix::net::UnixStream;

    let (mut server, mut client) = UnixStream::pair().unwrap();
    let writer = thread::spawn(move || {
        server.write_all(&frame(3, br#"{"nonce":"p1"}"#)).unwrap();
        let pong = transport::read_frame_with_opcode(&mut server).unwrap();
        server
            .write_all(&frame(1, br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#))
            .unwrap();
        pong
    });

    let reply = transport::read_reply(&mut client);
    let (opcode, payload) = writer.join().unwrap();
    assert_eq!(opcode, 4, "PING is answered with PONG");
    assert_eq!(payload.as_slice(), br#"{"nonce":"p1"}"#);
    assert!(matches!(
        reply,
        transport::Reply::Answered {
            rejection: None,
            ..
        }
    ));
}

#[cfg(unix)]
#[test]
fn close_frame_ends_the_session() {
    use std::os::unix::net::UnixStream;

    let (mut server, mut client) = UnixStream::pair().unwrap();
    let writer = thread::spawn(move || {
        server
            .write_all(&frame(2, br#"{"message":"closing"}"#))
            .unwrap();
    });

    let reply = transport::read_reply(&mut client);
    writer.join().unwrap();
    assert!(matches!(reply, transport::Reply::Close));
}

#[cfg(unix)]
#[test]
fn a_partial_frame_is_a_failed_read_not_a_silent_success() {
    use std::os::unix::net::UnixStream;

    let (mut server, mut client) = UnixStream::pair().unwrap();
    let framed = frame(1, br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#);
    let writer = thread::spawn(move || {
        server.write_all(&framed[..14]).unwrap();
    });

    let reply = transport::read_reply(&mut client);
    writer.join().unwrap();
    assert!(matches!(reply, transport::Reply::Failed(_)));
}

#[cfg(unix)]
#[test]
fn heartbeat_uses_a_fresh_nonce_and_reconnects_a_dead_socket() {
    use std::os::unix::net::UnixListener;

    const READY: &[u8] =
        br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"1","username":"nick"}}}"#;
    const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

    let (dir, path) = transport::temp_socket("heartbeat");
    let listener = UnixListener::bind(&path).unwrap();
    let (tx, rx) = mpsc::channel();
    let (resumed_tx, resumed_rx) = mpsc::channel();

    let server = thread::spawn(move || {
        let (mut first, _) = listener.accept().unwrap();
        let handshake = transport::read_frame_with_opcode(&mut first).unwrap().1;
        first.write_all(&frame(1, READY)).unwrap();
        let activity = transport::read_frame_with_opcode(&mut first).unwrap().1;
        first.write_all(&frame(1, REPLY)).unwrap();
        let heartbeat = transport::read_frame_with_opcode(&mut first).unwrap().1;
        first.write_all(&frame(1, REPLY)).unwrap();
        tx.send((handshake, activity, heartbeat)).unwrap();
        // Close the peer without changing the activity. The next heartbeat
        // write must fail and take the reconnect path.
        drop(first);

        let (mut second, _) = listener.accept().unwrap();
        let _ = transport::read_frame_with_opcode(&mut second).unwrap();
        second.write_all(&frame(1, READY)).unwrap();
        let resumed = transport::read_frame_with_opcode(&mut second).unwrap().1;
        second.write_all(&frame(1, REPLY)).unwrap();
        resumed_tx.send(resumed).unwrap();
    });

    let presence = DiscordPresence::default();
    presence.set_activity(Some(PresenceActivity {
        details: "Trabalhando".into(),
        state: Some("Ocioso".into()),
        started_at: Some(1_700_000_000_000),
    }));

    let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&statuses);
    let shared = Arc::clone(&presence.shared);
    let worker = thread::spawn(move || {
        let emit = move |status: PresenceStatus| {
            seen.lock().unwrap().push(status);
        };
        worker::run_worker_with(
            shared,
            &emit,
            &|| vec![path.clone()],
            worker::WorkerTimings {
                heartbeat: Duration::from_millis(200),
                reconnect: Duration::from_millis(200),
            },
        );
    });

    let (handshake, activity, heartbeat) = rx
        .recv_timeout(Duration::from_secs(5))
        .expect("activity and heartbeat frames");
    let handshake: Value = serde_json::from_slice(&handshake).unwrap();
    assert_eq!(handshake["client_id"], DISCORD_APP_ID);
    let sent: Value = serde_json::from_slice(&activity).unwrap();
    let repeated: Value = serde_json::from_slice(&heartbeat).unwrap();
    assert_eq!(sent["cmd"], "SET_ACTIVITY");
    assert_eq!(sent["args"]["activity"]["details"], "Trabalhando");
    assert_eq!(
        sent["args"]["activity"]["timestamps"]["start"],
        1_700_000_000_000i64
    );
    assert_ne!(
        sent["nonce"], repeated["nonce"],
        "heartbeat gets a fresh nonce"
    );
    assert_eq!(
        sent["args"]["activity"], repeated["args"]["activity"],
        "text and timestamp stay frozen"
    );

    let resumed = resumed_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("frame after reconnect");
    let resumed: Value = serde_json::from_slice(&resumed).unwrap();
    assert_eq!(
        resumed["args"]["activity"], sent["args"]["activity"],
        "reconnect keeps the same visible activity"
    );

    {
        let (lock, wake) = &*presence.shared;
        let mut guard = lock.lock().unwrap();
        guard.shutdown = true;
        wake.notify_all();
    }
    worker.join().unwrap();
    server.join().unwrap();

    let connected: Vec<bool> = statuses
        .lock()
        .unwrap()
        .iter()
        .map(|status| status.connected)
        .collect();
    assert!(
        connected.starts_with(&[true, false, true]),
        "connected -> disconnected -> reconnected, got {connected:?}"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn clear_skips_the_coalescing_window() {
    use std::os::unix::net::UnixListener;

    const READY: &[u8] =
        br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"1","username":"nick"}}}"#;
    const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

    let (dir, path) = transport::temp_socket("clear-now");
    let listener = UnixListener::bind(&path).unwrap();
    let (activity_tx, activity_rx) = mpsc::channel();
    let (clear_tx, clear_rx) = mpsc::channel();

    let server = thread::spawn(move || {
        let (mut connection, _) = listener.accept().unwrap();
        let _ = transport::read_frame_with_opcode(&mut connection).unwrap();
        connection.write_all(&frame(1, READY)).unwrap();
        let _ = transport::read_frame_with_opcode(&mut connection).unwrap();
        connection.write_all(&frame(1, REPLY)).unwrap();
        activity_tx.send(()).unwrap();
        let clear = transport::read_frame_with_opcode(&mut connection)
            .unwrap()
            .1;
        connection.write_all(&frame(1, REPLY)).unwrap();
        clear_tx.send(clear).unwrap();
    });

    let presence = DiscordPresence::default();
    presence.set_activity(Some(PresenceActivity {
        details: "Trabalhando".into(),
        state: None,
        started_at: None,
    }));
    let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&statuses);
    let shared = Arc::clone(&presence.shared);
    let worker = thread::spawn(move || {
        let emit = move |status: PresenceStatus| {
            seen.lock().unwrap().push(status);
        };
        worker::run_worker_with(
            shared,
            &emit,
            &|| vec![path.clone()],
            worker::WorkerTimings {
                heartbeat: Duration::from_secs(30),
                reconnect: Duration::from_millis(200),
            },
        );
    });

    activity_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("first activity");
    let toggled = Instant::now();
    presence.set_activity(None);
    let clear = clear_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("clear frame");
    assert!(
        toggled.elapsed() < Duration::from_secs(1),
        "clear took {:?}",
        toggled.elapsed()
    );
    let value: Value = serde_json::from_slice(&clear).unwrap();
    assert_eq!(value["cmd"], "SET_ACTIVITY");
    assert!(value["args"]["activity"].is_null());

    {
        let (lock, wake) = &*presence.shared;
        let mut guard = lock.lock().unwrap();
        guard.shutdown = true;
        wake.notify_all();
    }
    worker.join().unwrap();
    server.join().unwrap();
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn a_failed_clear_is_retried_once_before_the_reconnect_cycle() {
    use std::os::unix::net::UnixListener;

    const READY: &[u8] =
        br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"1","username":"nick"}}}"#;
    const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

    let (dir, path) = transport::temp_socket("clear-retry");
    let listener = UnixListener::bind(&path).unwrap();
    let (clear_tx, clear_rx) = mpsc::channel();
    let (retry_tx, retry_rx) = mpsc::channel();
    let (connected_tx, connected_rx) = mpsc::channel();

    let server = thread::spawn(move || {
        let (mut first, _) = listener.accept().unwrap();
        let _ = transport::read_frame_with_opcode(&mut first).unwrap();
        first.write_all(&frame(1, READY)).unwrap();
        // Queue replies before the worker writes: the read must not depend
        // on how the threads happen to be scheduled under load.
        first.write_all(&frame(1, REPLY)).unwrap();
        let _ = transport::read_frame_with_opcode(&mut first).unwrap();
        let clear = transport::read_frame_with_opcode(&mut first).unwrap().1;
        // A short reply: the header promises more bytes than arrive, so
        // the worker must drop this socket and retry the clear.
        first
            .write_all(&frame(1, br#"{"cmd":"SET_ACTIVITY""#))
            .unwrap();
        clear_tx.send((clear, Instant::now())).unwrap();
        drop(first);

        let (mut second, _) = listener.accept().unwrap();
        let _ = transport::read_frame_with_opcode(&mut second).unwrap();
        second.write_all(&frame(1, READY)).unwrap();
        second.write_all(&frame(1, REPLY)).unwrap();
        let retried = transport::read_frame_with_opcode(&mut second).unwrap().1;
        retry_tx.send((retried, Instant::now())).unwrap();
    });

    let presence = DiscordPresence::default();
    presence.set_activity(Some(PresenceActivity {
        details: "Trabalhando".into(),
        state: None,
        started_at: None,
    }));
    let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&statuses);
    let shared = Arc::clone(&presence.shared);
    let worker = thread::spawn(move || {
        let emit = move |status: PresenceStatus| {
            let connected = status.connected;
            seen.lock().unwrap().push(status);
            if connected {
                let _ = connected_tx.send(());
            }
        };
        worker::run_worker_with(
            shared,
            &emit,
            &|| vec![path.clone()],
            worker::WorkerTimings {
                heartbeat: Duration::from_secs(30),
                reconnect: Duration::from_millis(200),
            },
        );
    });

    // Wait until the first write has published its status before toggling
    // off; otherwise that in-flight write can legitimately emit `true`
    // again after set_activity(None) flipped the shared flag.
    connected_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("first connected status");
    let toggled = Instant::now();
    presence.set_activity(None);
    let (clear, first_at) = clear_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("clear");
    let (retried, retry_at) = retry_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("retried clear");
    assert!(
        retry_at.duration_since(toggled) < Duration::from_secs(1),
        "retry took {:?}",
        retry_at.duration_since(toggled)
    );
    assert!(retry_at > first_at);
    for frame in [clear, retried] {
        let value: Value = serde_json::from_slice(&frame).unwrap();
        assert_eq!(value["cmd"], "SET_ACTIVITY");
        assert!(value["args"]["activity"].is_null());
    }

    {
        let (lock, wake) = &*presence.shared;
        let mut guard = lock.lock().unwrap();
        guard.shutdown = true;
        wake.notify_all();
    }
    worker.join().unwrap();
    server.join().unwrap();

    // Monotonic facts instead of an exact event sequence: a duplicate
    // `true` is a real transition, not a failure of this test.
    let connected: Vec<bool> = statuses
        .lock()
        .unwrap()
        .iter()
        .map(|status| status.connected)
        .collect();
    assert_eq!(
        connected.iter().filter(|&&value| !value).count(),
        1,
        "exactly one disconnect, got {connected:?}"
    );
    assert!(
        connected.last() == Some(&true),
        "ends reconnected, got {connected:?}"
    );
    let _ = std::fs::remove_dir_all(&dir);
}

#[cfg(unix)]
#[test]
fn too_many_pings_end_the_read() {
    use std::os::unix::net::UnixStream;

    const PING: &[u8] = br#"{"nonce":"p"}"#;

    let (mut server, mut client) = UnixStream::pair().unwrap();
    server
        .set_read_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    let writer = thread::spawn(move || {
        for _ in 0..9 {
            server.write_all(&frame(3, PING)).unwrap();
        }
        for _ in 0..8 {
            let (opcode, payload) = transport::read_frame_with_opcode(&mut server).unwrap();
            assert_eq!(opcode, 4, "the first eight PINGs get PONGs");
            assert_eq!(payload.as_slice(), PING);
        }
    });

    let reply = transport::read_reply(&mut client);
    writer.join().unwrap();
    match reply {
        transport::Reply::Failed(reason) => {
            assert!(reason.contains("PING"), "unexpected failure: {reason}");
        }
        other => panic!("the ninth PING must end the read, got {other:?}"),
    }
}

#[cfg(unix)]
#[test]
fn a_late_ready_fills_the_identity_without_discarding_the_frame() {
    use std::os::unix::net::UnixListener;

    const READY: &[u8] = br#"{"cmd":"DISPATCH","evt":"READY","data":{"user":{"id":"9","username":"late","global_name":"Late","avatar":"x"}}}"#;
    const REPLY: &[u8] = br#"{"cmd":"SET_ACTIVITY","evt":null,"data":{}}"#;

    let (dir, path) = transport::temp_socket("late-ready");
    let listener = UnixListener::bind(&path).unwrap();
    let (activity_tx, activity_rx) = mpsc::channel();
    let server = thread::spawn(move || {
        let (mut connection, _) = listener.accept().unwrap();
        let _ = transport::read_frame_with_opcode(&mut connection).unwrap();
        // No READY during the handshake: it arrives only after the first
        // activity is written, once the handshake read has timed out.
        let activity = transport::read_frame_with_opcode(&mut connection)
            .unwrap()
            .1;
        connection.write_all(&frame(1, READY)).unwrap();
        connection.write_all(&frame(1, REPLY)).unwrap();
        activity_tx.send(activity).unwrap();
    });

    let presence = DiscordPresence::default();
    presence.set_activity(Some(PresenceActivity {
        details: "Trabalhando".into(),
        state: None,
        started_at: None,
    }));
    let (user_tx, user_rx) = mpsc::channel();
    let statuses: Arc<Mutex<Vec<PresenceStatus>>> = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&statuses);
    let shared = Arc::clone(&presence.shared);
    let worker = thread::spawn(move || {
        let emit = move |status: PresenceStatus| {
            seen.lock().unwrap().push(status.clone());
            if let Some(user) = status.user {
                let _ = user_tx.send(user);
            }
        };
        worker::run_worker_with(
            shared,
            &emit,
            &|| vec![path.clone()],
            worker::WorkerTimings {
                heartbeat: Duration::from_secs(30),
                reconnect: Duration::from_millis(200),
            },
        );
    });

    activity_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("activity reached Discord");
    let user = user_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("late READY reached the identity card");
    assert_eq!(user.username, "late");
    assert_eq!(user.global_name.as_deref(), Some("Late"));

    {
        let (lock, wake) = &*presence.shared;
        let mut guard = lock.lock().unwrap();
        guard.shutdown = true;
        wake.notify_all();
    }
    worker.join().unwrap();
    server.join().unwrap();
    let _ = std::fs::remove_dir_all(&dir);
}
