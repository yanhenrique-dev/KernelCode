use super::*;
use std::os::unix::process::CommandExt;

fn spawn_group(script: &str) -> std::process::Child {
    Command::new("sh")
        .args(["-c", script])
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawn test process")
}

fn wait_dead(pid: u32, child: &mut std::process::Child) -> bool {
    for _ in 0..40 {
        let _ = child.try_wait();
        // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
        let leader_gone = unsafe { libc::kill(pid as i32, 0) != 0 };
        // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
        let group_gone = unsafe { libc::kill(-(pid as i32), 0) != 0 };
        if leader_gone && group_gone {
            return true;
        }
        thread::sleep(Duration::from_millis(50));
    }
    false
}

/// A real child so `install_spawn` can be exercised directly, rather than
/// through a helper that re-states its condition.
fn live_child() -> (Arc<LiveChild>, std::process::Child) {
    let mut child = Command::new("sleep")
        .arg("30")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawn test process");
    let pid = child.id();
    let stdin = child.stdin.take().expect("test child stdin");
    (
        Arc::new(LiveChild {
            cwd: PathBuf::from("/test"),
            stdin: Mutex::new(stdin),
            pid,
            identity: crate::resources::identity(pid),
        }),
        child,
    )
}

fn reap(mut child: std::process::Child) {
    let _ = child.kill();
    let _ = child.wait();
}

#[test]
fn install_spawn_keeps_a_child_nothing_cancelled() {
    let host = HarnessHost::new();
    let (epoch, kill_all, _) = host.begin_spawn("s1");
    let (live, child) = live_child();
    let pid = live.pid;
    assert!(host
        .install_spawn("s1".into(), epoch, kill_all, live)
        .is_none());
    assert_eq!(host.get("s1").map(|live| live.pid), Some(pid));
    reap(child);
}

#[test]
fn install_spawn_rejects_a_child_killed_mid_spawn() {
    let host = HarnessHost::new();
    let (epoch, kill_all, _) = host.begin_spawn("s1");
    host.kill_session("s1");
    let (live, child) = live_child();
    assert!(host
        .install_spawn("s1".into(), epoch, kill_all, live)
        .is_some());
    assert!(host.get("s1").is_none());
    reap(child);
}

#[test]
fn install_spawn_rejects_a_child_after_kill_all() {
    let host = HarnessHost::new();
    let (epoch, kill_all, _) = host.begin_spawn("s1");
    host.kill_all();
    let (live, child) = live_child();
    assert!(host
        .install_spawn("s1".into(), epoch, kill_all, live)
        .is_some());
    assert!(host.get("s1").is_none());
    reap(child);
}

#[test]
fn kill_during_spawn_invalidates_the_stamp() {
    let host = HarnessHost::new();
    let (epoch, kill_all, prev) = host.begin_spawn("s1");
    assert!(prev.is_none());
    assert!(host.spawn_stamp_current("s1", epoch, kill_all));
    host.kill_session("s1");
    assert!(!host.spawn_stamp_current("s1", epoch, kill_all));
}

#[test]
fn overlapping_spawn_invalidates_the_earlier_one() {
    let host = HarnessHost::new();
    let first = host.begin_spawn("s1");
    let second = host.begin_spawn("s1");
    assert!(!host.spawn_stamp_current("s1", first.0, first.1));
    assert!(host.spawn_stamp_current("s1", second.0, second.1));
}

#[test]
fn kill_all_rejects_an_in_flight_spawn() {
    let host = HarnessHost::new();
    let (epoch, kill_all, _) = host.begin_spawn("s1");
    host.kill_all();
    assert!(!host.spawn_stamp_current("s1", epoch, kill_all));
}

#[test]
fn terminate_reaps_the_process_group() {
    let mut child = spawn_group("sleep 30 & sleep 30");
    let pid = child.id();
    assert!(tree_alive(pid));
    terminate_after(pid, Duration::from_millis(100));
    if !wait_dead(pid, &mut child) {
        let _ = child.kill();
        panic!("process group survived terminate");
    }
}

/// A zombie still answers `kill(pid, 0)`, so wait for the kernel to reap
/// the orphan as well as for the signal to land.
fn process_gone(pid: u32) -> bool {
    if !process_alive(pid) {
        return true;
    }
    std::fs::read_to_string(format!("/proc/{pid}/stat"))
        .ok()
        .and_then(|stat| {
            let state = stat.split_whitespace().nth(2)?;
            Some(state == "Z")
        })
        .unwrap_or(false)
}

#[test]
fn a_killed_parent_takes_its_children_with_it() {
    let mut helper = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "--ignored",
            "harness::tests::pdeathsig_probe",
            "--nocapture",
        ])
        .env("KERNELCODE_PDEATHSIG_PROBE", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawn probe");
    let stdout = helper.stdout.take().expect("probe stdout");
    let mut lines = BufReader::new(stdout).lines();
    let pid = loop {
        let line = lines
            .next()
            .expect("probe exited before printing its child")
            .expect("read probe line");
        if let Some(pid) = line.trim().strip_prefix("child=") {
            break pid.parse::<u32>().expect("child pid");
        }
    };
    assert!(process_alive(pid));

    // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
    unsafe { libc::kill(helper.id() as libc::pid_t, libc::SIGKILL) };
    let _ = helper.wait();

    let deadline = Instant::now() + Duration::from_secs(5);
    let mut gone = false;
    while Instant::now() < deadline {
        if process_gone(pid) {
            gone = true;
            break;
        }
        thread::sleep(Duration::from_millis(20));
    }
    if !gone {
        // SAFETY: `kill` has no memory-safety contract; an invalid pid fails with ESRCH.
        unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
    }
    assert!(gone, "child survived its parent's SIGKILL");
}

/// Runs in a child test process: spawn a managed child, print its pid,
/// then wait to be killed. Waiting on the child would defeat the probe:
/// the parent must die while the child is still running.
#[test]
#[ignore]
#[allow(clippy::zombie_processes)]
fn pdeathsig_probe() {
    if std::env::var_os("KERNELCODE_PDEATHSIG_PROBE").is_none() {
        return;
    }
    let mut cmd = Command::new("sleep");
    cmd.arg("30")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    isolate_child(&mut cmd);
    let child = cmd.spawn().expect("spawn probe child");
    println!("child={}", child.id());
    let _ = std::io::stdout().flush();
    thread::sleep(Duration::from_secs(30));
}

#[test]
fn kill_completes_while_a_stdin_write_is_blocked() {
    use std::io::Write;
    let host = HarnessHost::new();
    // `sleep` never drains stdin: filling the pipe wedges the writer while
    // it holds the stdin mutex — the worst case recovery must survive.
    let (live, mut child) = live_child();
    host.lock_inner()
        .children
        .insert("wedged".to_string(), live.clone());
    let writer = thread::spawn(move || {
        let payload = vec![b'x'; 8 * 1024 * 1024];
        let mut stdin = live.stdin.lock().unwrap_or_else(|e| e.into_inner());
        let _ = stdin.write_all(&payload);
    });
    thread::sleep(Duration::from_millis(200));
    // Kill needs neither the stdin mutex nor the writer's thread.
    let live = host
        .kill_session("wedged")
        .expect("wedged child registered");
    terminate(live.pid);
    let deadline = Instant::now() + Duration::from_secs(15);
    while !writer.is_finished() && Instant::now() < deadline {
        thread::sleep(Duration::from_millis(50));
    }
    assert!(writer.is_finished(), "blocked write survived the kill");
    let _ = writer.join();
    let _ = child.wait();
}

#[test]
fn terminate_escalates_to_sigkill() {
    let mut child = spawn_group("trap '' TERM; while true; do sleep 1; done");
    let pid = child.id();
    assert!(tree_alive(pid));
    terminate_after(pid, Duration::from_millis(150));
    if !wait_dead(pid, &mut child) {
        let _ = child.kill();
        panic!("SIGTERM-ignoring process survived SIGKILL escalate");
    }
}

#[test]
fn terminate_escalates_after_group_leader_exits() {
    let mut child = spawn_group(
        "trap 'exit 0' TERM; sh -c 'trap \"\" TERM; while true; do sleep 1; done' & wait",
    );
    let pid = child.id();
    assert!(tree_alive(pid));
    terminate_after(pid, Duration::from_millis(150));
    if !wait_dead(pid, &mut child) {
        let _ = child.kill();
        panic!("process group survived after its leader exited");
    }
}

/// Read the pid the fake CLI recorded. The CLI writes it before exiting, so
/// by the time the wait thread has reaped the leader the file is complete.
fn read_pid_file(path: &Path) -> u32 {
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        if let Ok(text) = std::fs::read_to_string(path) {
            if let Ok(pid) = text.trim().parse() {
                return pid;
            }
        }
        assert!(
            Instant::now() < deadline,
            "the fake CLI never recorded its descendant pid"
        );
        thread::sleep(Duration::from_millis(10));
    }
}

/// SIGKILL the group when an assertion fails, so a red test never leaves the
/// TERM-ignoring descendant running behind it.
struct GroupCleanup(Option<u32>);

impl GroupCleanup {
    fn disarm(&mut self) {
        self.0 = None;
    }
}

impl Drop for GroupCleanup {
    fn drop(&mut self) {
        if let Some(pid) = self.0 {
            signal_tree(pid, TreeSignal::Kill);
            wait_until_dead(&[pid], Instant::now() + Duration::from_millis(500));
        }
    }
}

/// A harness CLI can start an MCP server or a background shell that inherits
/// its stdout. When the CLI exits, that descendant holds the pipe open, so the
/// wait path has to reap the whole group before draining the output and
/// announcing the exit — otherwise the reader keeps emitting after exit and
/// the descendant outlives the session.
#[test]
fn natural_exit_reaps_the_group_before_announcing_exit() {
    use std::os::unix::fs::PermissionsExt;

    const LINE_MAX: usize = 1 << 20;

    let dir = scratch_dir("harness-natural-exit");
    let pidfile = dir.join("descendant.pid");
    let cli = dir.join("opencode-natural-exit");
    std::fs::write(
        &cli,
        r#"#!/bin/sh
sh -c 'trap "" TERM; echo $$ > "$1"; sleep 30' sh "$1" &
while [ ! -s "$1" ]; do sleep 0.01; done
exit 0
"#,
    )
    .unwrap();
    std::fs::set_permissions(&cli, std::fs::Permissions::from_mode(0o755)).unwrap();

    let mut cmd = Command::new(&cli);
    cmd.arg(&pidfile)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    isolate_child(&mut cmd);
    let mut child = spawn_managed(&mut cmd).expect("spawn fake CLI");
    let pid = child.id();
    let stdin = child.stdin.take().expect("fake CLI stdin");
    let stdout = child.stdout.take().expect("fake CLI stdout");

    // The descendant inherits stdout, so this drain only completes after the
    // group dies or the 500 ms wait expires.
    let (stdout_tx, drained) = spawn_output_batcher(|_| {});
    let marker = oversized_line_marker("stdout", LINE_MAX);
    let reader = thread::spawn(move || {
        pump_lines(BufReader::new(stdout), LINE_MAX, &marker, |line| {
            stdout_tx.send(line).is_ok()
        });
    });

    let host = HarnessHost::new();
    host.lock_inner().children.insert(
        "natural-exit".to_string(),
        Arc::new(LiveChild {
            cwd: dir.clone(),
            stdin: Mutex::new(stdin),
            pid,
            identity: crate::resources::identity(pid),
        }),
    );

    let mut cleanup = GroupCleanup(Some(pid));
    let exited = Arc::new(Mutex::new(None));
    let seen = exited.clone();
    let pid_path = pidfile.clone();
    finish_harness_exit(
        &mut child,
        pid,
        &drained,
        Some(&host),
        "natural-exit",
        move |event, exit| {
            assert_eq!(event, EXIT_EVENT);
            let descendant = read_pid_file(&pid_path);
            assert!(
                process_gone(descendant),
                "descendant {descendant} survived the harness exit"
            );
            *seen.lock().unwrap() = Some(exit);
        },
    );

    assert!(host.get("natural-exit").is_none());
    let exit = exited
        .lock()
        .unwrap()
        .clone()
        .expect("exit event published");
    assert_eq!(exit.session_id, "natural-exit");
    assert_eq!(exit.code, Some(0));
    assert_eq!(exit.pid, pid);

    let deadline = Instant::now() + Duration::from_secs(5);
    while !reader.is_finished() && Instant::now() < deadline {
        thread::sleep(Duration::from_millis(20));
    }
    assert!(
        reader.is_finished(),
        "stdout reader stayed blocked after exit"
    );
    let _ = reader.join();

    cleanup.disarm();
    let _ = std::fs::remove_dir_all(&dir);
}

fn live_group(script: &str) -> (Arc<LiveChild>, std::process::Child) {
    let mut child = Command::new("sh")
        .args(["-c", script])
        .process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawn grouped child");
    let pid = child.id();
    let stdin = child.stdin.take().expect("grouped child stdin");
    (
        Arc::new(LiveChild {
            cwd: PathBuf::from("/test"),
            stdin: Mutex::new(stdin),
            pid,
            identity: crate::resources::identity(pid),
        }),
        child,
    )
}

#[test]
fn kill_all_reaps_term_ignoring_children_before_return() {
    let host = HarnessHost::new();
    let (epoch, kill_all, _) = host.begin_spawn("s1");
    let (live, child) = live_group("trap '' TERM; while true; do sleep 1; done");
    let pid = live.pid;
    // `harness_spawn` always leaves a thread owning the `Child`. Without one
    // the SIGKILLed leader lingers as a zombie that `kill(pid, 0)` still
    // answers, so the test would not be exercising the real shutdown.
    let waiter = thread::spawn(move || {
        let mut child = child;
        let _ = child.wait();
    });
    assert!(host
        .install_spawn("s1".into(), epoch, kill_all, live)
        .is_none());
    host.kill_all();
    let alive = tree_alive(pid);
    let _ = waiter.join();
    assert!(
        !alive,
        "kill_all returned while the harness tree was still alive"
    );
}

#[test]
fn reap_snapshots_kills_a_marked_orphan() {
    let mut child = Command::new("sh")
        .args(["-c", "trap '' TERM; while true; do sleep 1; done"])
        .process_group(0)
        .env(HARNESS_PARENT_ENV, "2147483646")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawn marked orphan");
    let pid = child.id();
    reap_snapshots(
        &[ProcessSnapshot {
            pid,
            ppid: 1,
            args: "/Users/n/.local/bin/opencode acp".into(),
            harness_parent: Some(2_147_483_646),
        }],
        std::process::id(),
    );
    if !wait_dead(pid, &mut child) {
        let _ = child.kill();
        panic!("marked orphan survived reap_snapshots");
    }
}

#[test]
fn reap_snapshots_spares_children_of_this_process() {
    let mut child = Command::new("sleep")
        .arg("30")
        .process_group(0)
        .env(HARNESS_PARENT_ENV, std::process::id().to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("spawn live child");
    let pid = child.id();
    reap_snapshots(
        &[ProcessSnapshot {
            pid,
            ppid: std::process::id(),
            args: "sleep 30".into(),
            harness_parent: Some(std::process::id()),
        }],
        std::process::id(),
    );
    if !tree_alive(pid) {
        let _ = child.try_wait();
        panic!("reap_snapshots killed a child of this process");
    }
    reap(child);
}

/// The marker is what lets the next launch tell a crashed run's leftovers
/// from a live instance's children. Every spawn funnels through
/// `isolate_child`, so losing it here silently un-reaps probes and shells.
#[cfg(unix)]
#[test]
fn only_text_file_busy_is_worth_respawning_for() {
    assert!(is_text_file_busy(&std::io::Error::from_raw_os_error(
        libc::ETXTBSY
    )));
    assert!(!is_text_file_busy(&std::io::Error::from_raw_os_error(
        libc::ENOENT
    )));
    assert!(!is_text_file_busy(&std::io::Error::other("no errno")));
}

#[test]
fn isolate_child_stamps_the_reap_marker() {
    let pid = std::process::id().to_string();
    let mut cmd = Command::new("true");
    isolate_child(&mut cmd);
    assert!(cmd.get_envs().any(|(key, value)| {
        key == std::ffi::OsStr::new(HARNESS_PARENT_ENV)
            && value == Some(std::ffi::OsStr::new(pid.as_str()))
    }));
}

#[test]
fn runtime_binary_paths_stay_fixed_for_the_process() {
    let runtime = Mutex::new(None);
    let old = HashMap::from([("opencode".to_string(), "/old".to_string())]);
    let new = HashMap::from([("opencode".to_string(), "/new".to_string())]);

    assert_eq!(initialize_runtime_binary_paths(&runtime, old.clone()), old);
    assert_eq!(initialize_runtime_binary_paths(&runtime, new), old);
}

#[test]
fn which_in_path_takes_the_first_executable_hit() {
    use std::os::unix::fs::PermissionsExt;

    let dir = std::env::temp_dir().join(format!("kernelcode-which-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let (empty, unreadable, real) = (dir.join("a"), dir.join("b"), dir.join("c"));
    for sub in [&empty, &unreadable, &real] {
        std::fs::create_dir_all(sub).unwrap();
    }

    // A same-named file that is not executable must not win.
    let decoy = unreadable.join("opencode");
    std::fs::write(&decoy, b"not a program\n").unwrap();
    std::fs::set_permissions(&decoy, std::fs::Permissions::from_mode(0o644)).unwrap();

    let target = real.join("opencode");
    std::fs::write(&target, b"#!/bin/sh\n").unwrap();
    std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755)).unwrap();

    let path = format!(
        "{}::{}:{}",
        empty.display(),
        unreadable.display(),
        real.display()
    );
    assert_eq!(which_in_path(&path, "opencode"), Some(target));
    assert_eq!(which_in_path(&path, "codex"), None);
    assert_eq!(which_in_path("", "opencode"), None);

    let _ = std::fs::remove_dir_all(&dir);
}

/// A stand-in CLI that answers `--version` and nothing else.
fn fake_opencode(dir: &Path, name: &str, version: &str) -> PathBuf {
    use std::os::unix::fs::PermissionsExt;

    let path = dir.join(name);
    std::fs::write(
        &path,
        format!("#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo \"{version}\"; fi\n"),
    )
    .unwrap();
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
    path
}

fn scratch_dir(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("kernelcode-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

/// With more than one distinct executable the first candidate wins, so the
/// version floor reports "too old" against the binary the user actually has
/// instead of silently switching installs.
#[test]
fn pick_opencode_binary_keeps_the_first_candidate() {
    let dir = scratch_dir("opencode-pick-first");
    let first = fake_opencode(&dir, "opencode", "opencode v1.18.2");
    let second = fake_opencode(&dir, "opencode-copy", "opencode v2.1.4");

    assert_eq!(
        pick_opencode_binary(vec![first.clone(), second]),
        Some(first.clone())
    );

    let _ = std::fs::remove_dir_all(&dir);
}

/// Two paths can point at one install through a symlink. Dedupe has to
/// leave a single candidate so the probe runs once.
#[test]
fn distinct_opencode_binaries_collapses_a_symlink_onto_its_target() {
    let dir = scratch_dir("opencode-pick-symlink");
    let real = fake_opencode(&dir, "opencode", "opencode v2.1.4");
    let link = dir.join("opencode-link");
    std::os::unix::fs::symlink(&real, &link).unwrap();

    assert_eq!(
        distinct_opencode_binaries(vec![link.clone(), real.clone()]),
        vec![link]
    );

    let _ = std::fs::remove_dir_all(&dir);
}

/// A script shim is a different file from the binary it execs, so both
/// survive dedupe and the first offered path wins.
#[test]
fn pick_opencode_binary_keeps_the_first_for_a_script_shim() {
    use std::os::unix::fs::PermissionsExt;

    let dir = scratch_dir("opencode-pick-script-shim");
    let real = fake_opencode(&dir, "opencode", "opencode v2.1.4");
    let shim = dir.join("opencode-shim");
    std::fs::write(
        &shim,
        "#!/bin/sh\nexec \"$(dirname \"$0\")/opencode\" \"$@\"\n",
    )
    .unwrap();
    std::fs::set_permissions(&shim, std::fs::Permissions::from_mode(0o755)).unwrap();

    assert_eq!(
        distinct_opencode_binaries(vec![real.clone(), shim.clone()]).len(),
        2
    );
    assert_eq!(
        pick_opencode_binary(vec![real.clone(), shim.clone()]),
        Some(real)
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn pick_opencode_binary_ignores_missing_and_non_executable_candidates() {
    use std::os::unix::fs::PermissionsExt;

    let dir = scratch_dir("opencode-pick-skip");
    let decoy = dir.join("opencode");
    std::fs::write(&decoy, b"not a program\n").unwrap();
    std::fs::set_permissions(&decoy, std::fs::Permissions::from_mode(0o644)).unwrap();

    assert_eq!(pick_opencode_binary(vec![dir.join("absent"), decoy]), None);

    let _ = std::fs::remove_dir_all(&dir);
}

/// The configured path must name the `opencode` binary; anything else is
/// still rejected, so a mistyped path cannot point the app at an arbitrary
/// executable.
#[test]
fn configured_binary_accepts_the_opencode_name() {
    let dir = scratch_dir("opencode-configured-names");
    let stable = fake_opencode(&dir, "opencode", "opencode v2.1.4");
    let legacy = fake_opencode(&dir, "opencode2", "opencode v2.1.4");
    let other = fake_opencode(&dir, "opencode3", "opencode v2.1.4");

    assert_eq!(
        resolve_configured_harness_binary(
            &stable.to_string_lossy(),
            "opencode",
            OPENCODE_BINARY_NAMES
        ),
        Ok(stable)
    );
    assert!(resolve_configured_harness_binary(
        &legacy.to_string_lossy(),
        "opencode",
        OPENCODE_BINARY_NAMES
    )
    .is_err());
    assert!(resolve_configured_harness_binary(
        &other.to_string_lossy(),
        "opencode",
        OPENCODE_BINARY_NAMES
    )
    .is_err());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn configured_binary_still_rejects_relative_and_nul_paths() {
    for bad in ["opencode", "./opencode", "bin/opencode"] {
        assert!(resolve_configured_harness_binary(bad, "opencode", OPENCODE_BINARY_NAMES).is_err());
    }
    assert!(resolve_configured_harness_binary(
        "/tmp/open\0code",
        "opencode",
        OPENCODE_BINARY_NAMES
    )
    .is_err());
}

/// The real `opencode --version` prints `opencode v2.1.4`. The version
/// token may carry or drop the `v` and may carry a build suffix; the
/// provider marker stays required, so a file that prints a bare semver or
/// another tool's version is still rejected.
#[test]
fn configured_binary_version_accepts_the_shapes_opencode_prints() {
    let dir = scratch_dir("opencode-version-shapes");

    for (name, line) in [
        ("opencode-v", "opencode v2.1.4"),
        ("opencode-bare", "opencode 2.1.4"),
        ("opencode-build", "opencode v2.1.0-next.5"),
        ("opencode-meta", "opencode v2.1.4+build.9"),
    ] {
        let path = fake_opencode(&dir, name, line);
        assert_eq!(
            validate_harness_binary_version("opencode", &path),
            Ok(()),
            "{line}"
        );
    }

    for (name, line) in [
        ("bare-semver", "2.1.4"),
        ("other-cli", "node v22.1.0"),
        ("no-version", "opencode next"),
        ("two-parts", "opencode v2.1"),
        ("v1-release", "opencode v1.7.2"),
        ("v10-release", "opencode v10.0.0"),
    ] {
        let path = fake_opencode(&dir, name, line);
        assert!(
            validate_harness_binary_version("opencode", &path).is_err(),
            "{line}"
        );
    }

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn opencode_candidates_look_for_the_opencode_name() {
    let candidates = opencode_candidates();
    let names: Vec<String> = candidates
        .iter()
        .filter_map(|path| path.file_name()?.to_str().map(str::to_string))
        .collect();

    assert!(names.iter().all(|name| name == "opencode"));
    assert!(names.iter().any(|name| name == "opencode"));
}

#[test]
fn gui_search_path_puts_login_path_ahead_of_fallbacks() {
    let path = gui_search_path_from(
        Some("/custom/gh-dir:/usr/bin".into()),
        Some("/tmp/home".into()),
        Some("/inherited/bin".into()),
    );
    let parts: Vec<&str> = path.split(':').collect();
    let at = |dir: &str| parts.iter().position(|part| *part == dir).unwrap();
    assert_eq!(parts[0], "/custom/gh-dir");
    assert!(parts.contains(&"/tmp/home/.local/bin"));
    assert!(parts.contains(&"/usr/local/bin"));
    assert!(at("/custom/gh-dir") < at("/inherited/bin"));
    assert!(at("/inherited/bin") < at("/tmp/home/.local/bin"));
    assert!(at("/tmp/home/.local/bin") < at("/home/linuxbrew/.linuxbrew/bin"));
}

/// The login read can fail or time out, and the fixed dirs are guesses: a
/// CLI the user actually installed, on the PATH we were launched with,
/// has to win over an abandoned `~/.local/bin` one.
#[test]
fn inherited_path_beats_fixed_dirs_when_the_login_read_fails() {
    let path = gui_search_path_from(
        None,
        Some("/tmp/home".into()),
        Some("/opt/mise/shims:/usr/bin".into()),
    );
    let parts: Vec<&str> = path.split(':').collect();
    let at = |dir: &str| parts.iter().position(|part| *part == dir).unwrap();
    assert_eq!(parts[0], "/opt/mise/shims");
    assert!(at("/opt/mise/shims") < at("/tmp/home/.local/bin"));
    assert!(at("/tmp/home/.local/bin") < at("/home/linuxbrew/.linuxbrew/bin"));
}

#[test]
fn peeking_the_login_path_never_loads_or_waits_for_it() {
    let cache = Mutex::new(None);
    assert_eq!(peek_login_shell_path(&cache), None);
    assert!(cache.lock().unwrap().is_none());

    *cache.lock().unwrap() = Some(HashMap::from([("PATH".into(), "/login/bin".into())]));
    let held = cache.lock().unwrap();
    assert_eq!(peek_login_shell_path(&cache), None);
    drop(held);
    assert_eq!(peek_login_shell_path(&cache), Some("/login/bin".into()));
}

/// LFS repos run `git-lfs` from `status` and `diff`, and a desktop launch
/// inherits only `/usr/bin:/bin:…`, so the cached path has to add the
/// fixed dirs, plus the login PATH once it has been read.
#[test]
fn cached_gui_search_path_finds_homebrew_tools_from_a_desktop_launch() {
    let path = gui_search_path_from(
        peek_login_shell_path(&Mutex::new(None)),
        Some("/tmp/home".into()),
        Some("/usr/bin:/bin:/usr/sbin:/sbin".into()),
    );
    let parts: Vec<&str> = path.split(':').collect();
    assert_eq!(parts[0], "/usr/bin");
    assert!(parts.contains(&"/usr/sbin"));
    assert!(parts.contains(&"/home/linuxbrew/.linuxbrew/bin"));
    assert!(parts.contains(&"/tmp/home/.local/bin"));

    let cache = Mutex::new(Some(HashMap::from([("PATH".into(), "/login/bin".into())])));
    let path = gui_search_path_from(
        peek_login_shell_path(&cache),
        Some("/tmp/home".into()),
        Some("/inherited/bin".into()),
    );
    let parts: Vec<&str> = path.split(':').collect();
    let at = |dir: &str| parts.iter().position(|part| *part == dir).unwrap();
    assert_eq!(parts[0], "/login/bin");
    assert!(at("/login/bin") < at("/inherited/bin"));
    assert!(at("/inherited/bin") < at("/home/linuxbrew/.linuxbrew/bin"));
}

#[test]
fn resolve_gui_binary_finds_a_binary_on_the_gui_path() {
    use std::os::unix::fs::PermissionsExt;

    let dir = std::env::temp_dir().join(format!("kernelcode-gui-bin-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let target = dir.join("gh");
    std::fs::write(&target, b"#!/bin/sh\n").unwrap();
    std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755)).unwrap();

    let path = gui_search_path_from(Some(dir.to_string_lossy().into_owned()), None, None);
    assert_eq!(which_in_path(&path, "gh"), Some(target));

    let _ = std::fs::remove_dir_all(&dir);
}

/// Measures the first PATH read after boot with a slow (3 s) login
/// shell. Each mode runs in a fresh process because the cache fills once
/// per process. `cargo test login_shell_prewarm_bench -- --ignored
/// --nocapture`.
#[test]
#[ignore]
fn login_shell_prewarm_bench() {
    use std::os::unix::fs::PermissionsExt;
    use std::time::{SystemTime, UNIX_EPOCH};

    let dir = std::env::temp_dir().join(format!(
        "kernelcode-p8-shell-{}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    let shell = dir.join("slow-shell");
    std::fs::write(&shell, "#!/bin/sh\nsleep 3\nenv\n").unwrap();
    std::fs::set_permissions(&shell, std::fs::Permissions::from_mode(0o755)).unwrap();

    let probe = |mode: &str| -> u128 {
        let output = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "--ignored",
                "harness::tests::login_shell_prewarm_probe",
                "--nocapture",
            ])
            .env("KERNELCODE_SHELL_PROBE", mode)
            .env("SHELL", &shell)
            .output()
            .expect("run probe");
        let stdout = String::from_utf8_lossy(&output.stdout);
        let line = stdout
            .lines()
            .find(|line| line.starts_with("prewarm-probe"))
            .unwrap_or_else(|| {
                panic!(
                    "no probe line: {stdout}\n{}",
                    String::from_utf8_lossy(&output.stderr)
                )
            });
        println!("{line}");
        line.rsplit('=')
            .next()
            .unwrap()
            .trim_end_matches("ms")
            .parse()
            .unwrap()
    };

    let cold = probe("cold");
    let warm = probe("warm");
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        cold >= 2500,
        "cold read should wait for the slow shell, got {cold}ms"
    );
    assert!(
        warm < 500,
        "prewarmed read should come from the cache, got {warm}ms"
    );
}

#[test]
#[ignore]
fn login_shell_prewarm_probe() {
    let Ok(mode) = std::env::var("KERNELCODE_SHELL_PROBE") else {
        return;
    };
    if mode == "warm" {
        warm_login_shell_path();
    }
    // Give the background read time to overlap the boot, the way it would
    // between app start and the user's first commit.
    thread::sleep(Duration::from_millis(3200));
    let started = Instant::now();
    let _ = gui_search_path();
    println!(
        "prewarm-probe {mode}: first-path-read={}ms",
        started.elapsed().as_millis()
    );
}

#[test]
fn passwd_identity_resolves_the_current_user() {
    let id = passwd_identity().expect("passwd");
    assert!(!id.user.is_empty());
    assert!(PathBuf::from(&id.home).is_dir());
}
