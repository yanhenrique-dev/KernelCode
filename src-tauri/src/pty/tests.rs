use std::io::{Read, Write};
use std::sync::atomic::AtomicBool;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use super::fd::{close_fd, dup_fd, open_pty};
use super::io::{pty_should_flush, PTY_COALESCE, READ_CHUNK, WRITE_CHUNK, WRITE_QUEUE};
use super::model::{LivePty, PtyHost};
use super::shell::{login_args, usable_shell};

#[test]
fn login_args_for_common_shells() {
    assert_eq!(login_args("/bin/zsh"), &["-l"]);
    assert_eq!(login_args("/bin/bash"), &["-l"]);
    assert_eq!(login_args("/usr/bin/fish"), &["-l"]);
    assert_eq!(login_args("/usr/local/bin/nu"), &[] as &[&str]);
}

#[test]
fn usable_shell_rejects_missing_and_stub_shells() {
    assert!(!usable_shell(""));
    assert!(!usable_shell("zsh"));
    assert!(!usable_shell("/definitely/not/a/shell"));
    assert!(!usable_shell("/sbin/nologin"));
    assert!(!usable_shell("/usr/sbin/nologin"));
    assert!(!usable_shell("/bin/false"));
    assert!(usable_shell("/bin/sh"));
}

#[test]
fn usable_shell_rejects_non_executable_files() {
    use std::os::unix::fs::PermissionsExt;

    let dir = std::env::temp_dir().join(format!("kernelcode-shell-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let plain = dir.join("plain");
    std::fs::write(&plain, b"#!/bin/sh\n").unwrap();

    assert!(!usable_shell(plain.to_str().unwrap()));

    let mut perms = std::fs::metadata(&plain).unwrap().permissions();
    perms.set_mode(0o755);
    std::fs::set_permissions(&plain, perms).unwrap();
    assert!(usable_shell(plain.to_str().unwrap()));

    std::fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn pty_flush_waits_for_a_full_chunk_or_the_coalesce_window() {
    assert!(!pty_should_flush(1, Duration::from_millis(1)));
    assert!(pty_should_flush(READ_CHUNK, Duration::from_millis(1)));
    assert!(pty_should_flush(1, PTY_COALESCE));
}

#[test]
fn remove_if_pid_ignores_a_replaced_session() {
    let host = PtyHost::new();
    host.insert(
        "term".into(),
        Arc::new(LivePty {
            cwd: std::path::PathBuf::from("/test"),
            writer: Mutex::new(mpsc::sync_channel(1).0),
            master_fd: Mutex::new(-1),
            closed: AtomicBool::new(false),
            pid: 42,
        }),
    );
    assert!(host.remove_if_pid("term", 7).is_none());
    assert!(host.get("term").is_some());
    assert!(host.remove_if_pid("term", 42).is_some());
    assert!(host.get("term").is_none());
}

/// Writes 4 MiB through the writer thread (channel → fd) against a real
/// PTY, raw mode, with a slave-side drain, and times the loop: the same
/// workload the synchronous bench measured on the direct path. Prints
/// `pty-write-bench: <ms> (<MiB/s>)` under `--nocapture`.
#[test]
fn pty_write_bench_throughput() {
    use std::os::unix::io::FromRawFd;

    const TOTAL: usize = 4 * 1024 * 1024;
    let (master, slave) = open_pty(120, 40).expect("open pty");
    // SAFETY: All-zero is a valid `passwd` representation; fields are read only after a successful lookup.
    let mut termios: libc::termios = unsafe { std::mem::zeroed() };
    // SAFETY: `termios` is a live, correctly typed struct and `master` is an open terminal fd.
    assert_eq!(unsafe { libc::tcgetattr(master, &mut termios) }, 0);
    // SAFETY: `termios` is a live, correctly typed struct for the open terminal descriptor.
    unsafe { libc::cfmakeraw(&mut termios) };
    assert_eq!(
        // SAFETY: `termios` is fully initialized and `master` is an open terminal fd.
        unsafe { libc::tcsetattr(master, libc::TCSANOW, &termios) },
        0
    );
    let reader = thread::spawn(move || {
        // SAFETY: The descriptor is fresh and owned exclusively here; `File` closes it exactly once.
        let mut file = unsafe { std::fs::File::from_raw_fd(slave) };
        let mut buf = vec![0_u8; READ_CHUNK];
        let mut seen = 0_usize;
        while seen < TOTAL {
            match file.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => seen += n,
                Err(_) => break,
            }
        }
        seen
    });

    // SAFETY: The descriptor is fresh and owned exclusively here; `File` closes it exactly once.
    let writer_file = unsafe { std::fs::File::from_raw_fd(dup_fd(master).unwrap()) };
    let (serializer, write_rx) = mpsc::sync_channel::<Vec<u8>>(WRITE_QUEUE);
    thread::spawn(move || {
        let mut file = writer_file;
        for chunk in write_rx {
            if file.write_all(&chunk).and_then(|_| file.flush()).is_err() {
                break;
            }
        }
    });
    let live = Arc::new(LivePty {
        cwd: std::path::PathBuf::from("/test"),
        writer: Mutex::new(serializer),
        master_fd: Mutex::new(master),
        closed: AtomicBool::new(false),
        pid: std::process::id(),
    });

    let data = vec![0x61_u8; TOTAL];
    let started = Instant::now();
    // Mirrors pty_write's submission loop: one lock, chunked sends; the
    // timing covers submit to acknowledged fd drain on the slave side.
    let submit = live.writer.lock().expect("pty writer lock poisoned");
    for chunk in data.chunks(WRITE_CHUNK) {
        submit.send(chunk.to_vec()).unwrap();
    }
    drop(submit);
    // Wait for the writer thread to see the closed channel and flush.
    while !reader.is_finished() {
        thread::sleep(Duration::from_millis(2));
        if Instant::now() - started > Duration::from_secs(30) {
            break;
        }
    }
    let elapsed = started.elapsed();

    assert_eq!(reader.join().unwrap(), TOTAL);
    let ms = elapsed.as_millis();
    let mibs = (TOTAL as f64 / 1024.0 / 1024.0) / elapsed.as_secs_f64();
    println!("pty-write-bench: {ms}ms ({mibs:.1} MiB/s)");
    close_fd(master);
    // The dup disappears with the owning thread's end of the loop.
    thread::sleep(Duration::from_millis(50));
}

/// A full queue blocks the submitter (backpressure), a dead writer never
/// blocks a send forever, and submissions keep their order end to end.
#[test]
fn pty_write_channel_preserves_order_and_bounds_memory() {
    // Backpressure: with a two-slot queue and no consumer, the third
    // submit blocks until the receiver goes away, then errors.
    let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(2);
    tx.send(vec![1]).unwrap();
    tx.send(vec![2]).unwrap();
    let (ready_tx, ready_rx) = mpsc::channel();
    let (done_tx, done_rx) = mpsc::channel();
    thread::spawn(move || {
        ready_tx.send(()).unwrap();
        // Blocks: the queue is full and nobody is draining it.
        let _stuck = tx.send(vec![3]);
        done_tx.send(()).unwrap();
    });
    ready_rx.recv().unwrap();
    thread::sleep(Duration::from_millis(30));
    assert!(
        done_rx.try_recv().is_err(),
        "a full queue must block the submitter"
    );
    drop(rx);
    thread::sleep(Duration::from_millis(30));
    assert!(
        done_rx.try_recv().is_ok(),
        "the blocked submit must error when the writer is gone"
    );

    // Order: five payloads through a two-slot queue with a draining
    // writer arrive one by one, in submission order.
    let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(2);
    let seen = Arc::new(Mutex::new(Vec::new()));
    let seen_writer = seen.clone();
    let writer = thread::spawn(move || {
        for chunk in rx {
            seen_writer.lock().unwrap().push(chunk[0]);
        }
    });
    for value in 1..=5_u8 {
        tx.send(vec![value]).unwrap();
    }
    drop(tx);
    writer.join().unwrap();
    assert_eq!(
        *seen.lock().unwrap(),
        vec![1, 2, 3, 4, 5],
        "the writer thread must deliver submissions in order"
    );
}
