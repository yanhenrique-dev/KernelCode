use std::io::{Read, Write};
use std::sync::atomic::AtomicBool;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use super::fd::{close_fd, dup_fd, dup_stdio, open_pty};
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

/// Quit has to kill a foreground job that ignores HUP/TERM before `kill_all`
/// returns. Interactive job control gives that job its own process group, out
/// of reach of `terminate_all` (which only signals the shell's group), and the
/// old one-second escalation thread never runs once the app exits.
#[test]
fn kill_all_sigkills_a_foreground_job_that_ignores_hangup() {
    use std::os::unix::process::CommandExt;
    use std::process::Command;

    let dir = std::env::temp_dir().join(format!("kernelcode-pty-kill-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let pid_path = dir.join("job.pid");

    let mut guard = PtyJobGuard {
        shell: None,
        job_pgrp: None,
        master: None,
        slave: None,
        dir: dir.clone(),
    };

    let (master, slave) = open_pty(80, 24).expect("open pty");
    guard.master = Some(master);
    guard.slave = Some(slave);

    let mut command = Command::new("/bin/sh");
    command
        .arg("-i")
        .env("TERM", "xterm")
        .env("ENV", "/dev/null")
        .stdin(dup_stdio(slave).expect("stdin duplicate"))
        .stdout(dup_stdio(slave).expect("stdout duplicate"))
        .stderr(dup_stdio(slave).expect("stderr duplicate"));

    // SAFETY: `pre_exec` runs in the forked child and only calls the
    // async-signal-safe `setsid`, `ioctl` and `close`, capturing one `Copy`
    // descriptor and retaining no parent memory.
    unsafe {
        command.pre_exec(move || {
            if libc::setsid() < 0 {
                return Err(std::io::Error::last_os_error());
            }
            // The shell owns the terminal so job control can hand it to the
            // foreground job, which is what `TIOCGPGRP` reports on the master.
            if libc::ioctl(0, libc::TIOCSCTTY as _, 0) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            if slave > 2 {
                libc::close(slave);
            }
            Ok(())
        });
    }

    let child = command.spawn().expect("spawn interactive test shell");
    close_fd(slave);
    guard.slave = None;
    let shell_pid = child.id();
    guard.shell = Some(child);

    // The inner shell ignores both courtesy signals, stays in the terminal's
    // foreground group while it sleeps and reports its own pid.
    let script = "trap \"\" HUP TERM; echo $$ > \"$1\"; sleep 60";
    let line = format!(
        "sh -c {} sh {}\n",
        sh_quote(script),
        sh_quote(&pid_path.to_string_lossy())
    );
    write_all_fd(master, line.as_bytes());

    let job_pid = wait_for_pid_file(&pid_path, Duration::from_secs(10));
    assert!(job_pid > 1, "job reported an invalid pid: {job_pid}");
    guard.job_pgrp = Some(job_pid);
    assert_ne!(
        i32::try_from(shell_pid).unwrap(),
        job_pid,
        "job control must put the job in its own process group"
    );

    let until = Instant::now() + Duration::from_secs(5);
    while test_foreground_pgrp(master) != Some(job_pid) {
        assert!(
            Instant::now() < until,
            "job {job_pid} never became the terminal's foreground group"
        );
        thread::sleep(Duration::from_millis(10));
    }
    assert!(
        process_alive(job_pid),
        "the test job must be alive before kill_all"
    );

    // Prove the trap is active: otherwise the courtesy HUP/TERM would kill a
    // normal job and the test could pass on the old code without the
    // synchronous SIGKILL.
    for signal in [libc::SIGHUP, libc::SIGTERM] {
        // SAFETY: `job_pid` is a validated positive pid whose process group
        // was verified above; `kill` retains no memory after return.
        let sent = unsafe { libc::kill(-job_pid, signal) };
        assert_eq!(sent, 0, "failed to signal the test job's group");
    }
    thread::sleep(Duration::from_millis(50));
    assert!(
        process_alive(job_pid),
        "the test job must still ignore HUP/TERM"
    );

    let (writer, _write_rx) = mpsc::sync_channel(1);
    let host = PtyHost::new();
    host.insert(
        "term".into(),
        Arc::new(LivePty {
            cwd: dir.clone(),
            writer: Mutex::new(writer),
            master_fd: Mutex::new(guard.master.take().expect("master already handed off")),
            closed: AtomicBool::new(false),
            pid: shell_pid,
        }),
    );

    host.kill_all();

    // The old detached escalation fires after one second; a synchronous
    // SIGKILL lands here and leaves nothing runnable well before that.
    assert!(
        wait_process_dead(job_pid, Duration::from_millis(300)),
        "kill_all returned with foreground job {job_pid} still alive; the quit path must SIGKILL the job's group synchronously"
    );
    guard.job_pgrp = None;
}

/// Owns every resource the test allocates, so an early panic still kills the
/// interactive shell, its foreground job and removes the temp directory.
struct PtyJobGuard {
    shell: Option<std::process::Child>,
    job_pgrp: Option<i32>,
    master: Option<i32>,
    slave: Option<i32>,
    dir: std::path::PathBuf,
}

impl Drop for PtyJobGuard {
    fn drop(&mut self) {
        // SAFETY: `getpgrp` takes no arguments and cannot fail.
        let own_pgrp = unsafe { libc::getpgrp() };
        if let Some(fd) = self.master {
            if let Some(pgrp) = test_foreground_pgrp(fd) {
                kill_test_pgrp(pgrp, own_pgrp);
            }
        }
        if let Some(pgrp) = self.job_pgrp {
            kill_test_pgrp(pgrp, own_pgrp);
        }
        if let Some(fd) = self.master.take() {
            close_fd(fd);
        }
        if let Some(fd) = self.slave.take() {
            close_fd(fd);
        }
        if let Some(mut child) = self.shell.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn kill_test_pgrp(pgrp: i32, own_pgrp: i32) {
    if pgrp <= 1 || pgrp == own_pgrp {
        return;
    }
    // SAFETY: `pgrp` was validated positive and different from our own group,
    // so `-pgrp` names a real group and is never the special `-1`.
    unsafe {
        libc::kill(-pgrp, libc::SIGKILL);
    }
}

fn test_foreground_pgrp(master_fd: i32) -> Option<i32> {
    let mut pgrp: libc::pid_t = 0;
    // SAFETY: `master_fd` is an open master descriptor here and `pgrp` is a
    // live, correctly typed local that `TIOCGPGRP` fills in.
    if unsafe { libc::ioctl(master_fd, libc::TIOCGPGRP, &mut pgrp) } != 0 || pgrp <= 1 {
        return None;
    }
    Some(pgrp)
}

fn sh_quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "'\\''"))
}

fn write_all_fd(fd: i32, mut bytes: &[u8]) {
    while !bytes.is_empty() {
        // SAFETY: `bytes` is a live readable slice and `fd` is the open pty
        // master; the call neither retains the pointer nor the memory.
        let written = unsafe { libc::write(fd, bytes.as_ptr().cast(), bytes.len()) };
        if written > 0 {
            bytes = &bytes[written as usize..];
            continue;
        }
        let error = std::io::Error::last_os_error();
        assert_eq!(
            error.kind(),
            std::io::ErrorKind::Interrupted,
            "write to pty failed: {error}"
        );
    }
}

fn wait_for_pid_file(path: &std::path::Path, timeout: Duration) -> i32 {
    let until = Instant::now() + timeout;
    loop {
        if let Ok(text) = std::fs::read_to_string(path) {
            if let Ok(pid) = text.trim().parse::<i32>() {
                return pid;
            }
        }
        assert!(
            Instant::now() < until,
            "the test job never wrote its pid to {}",
            path.display()
        );
        thread::sleep(Duration::from_millis(10));
    }
}

/// A SIGKILLed job can linger as a zombie until its parent reaps it, so treat
/// `kill(pid, 0)` failure and the Linux zombie state as dead.
fn process_alive(pid: i32) -> bool {
    assert!(pid > 1, "refusing to probe an invalid pid");
    // SAFETY: `pid` is a validated positive pid, so this cannot become the
    // special `kill(0, 0)`/`kill(-1, 0)`; `kill` has no memory-safety terms.
    if unsafe { libc::kill(pid, 0) } != 0 {
        return false;
    }
    #[cfg(target_os = "linux")]
    {
        if matches!(proc_state(pid), Some('Z') | Some('X')) {
            return false;
        }
    }
    true
}

#[cfg(target_os = "linux")]
fn proc_state(pid: i32) -> Option<char> {
    let stat = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    let (_, fields) = stat.rsplit_once(')')?;
    fields.trim_start().chars().next()
}

fn wait_process_dead(pid: i32, timeout: Duration) -> bool {
    let until = Instant::now() + timeout;
    loop {
        if !process_alive(pid) {
            return true;
        }
        if Instant::now() >= until {
            return false;
        }
        thread::sleep(Duration::from_millis(5));
    }
}
