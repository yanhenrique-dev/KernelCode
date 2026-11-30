//! Keep agent descendants and optional indexing below the interactive UI.
use std::process::Command;
use std::sync::{Arc, OnceLock};
use tokio::sync::Semaphore;

use crate::error::{AppError, AppResult};

/// Applied in the child before exec, so compiler/tool descendants inherit it.
/// Best effort: an OS refusing a scheduling hint must not prevent a tool launch.
pub(crate) fn configure_child(command: &mut Command) {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // Only system calls here: the post-fork child must not allocate or lock.
        // SAFETY: Arguments are valid for this platform call and no caller memory is retained after return.
        unsafe {
            command.pre_exec(|| {
                let priority = libc::getpriority(libc::PRIO_PROCESS, 0).max(10);
                libc::setpriority(libc::PRIO_PROCESS, 0, priority);
                Ok(())
            });
        }
    }
    let _ = command;
}

/// Acquire before entering the blocking pool, so queued reads don't occupy
/// hundreds of threads. User mutations keep their existing independent path.
pub(crate) async fn read<F, R>(work: F) -> AppResult<R>
where
    F: FnOnce() -> R + Send + 'static,
    R: Send + 'static,
{
    static LIMIT: OnceLock<Arc<Semaphore>> = OnceLock::new();
    let permit = LIMIT
        .get_or_init(|| Arc::new(Semaphore::new(4)))
        .clone()
        .acquire_owned()
        .await
        .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        work()
    })
    .await
    .map_err(|error| AppError::from(error.to_string()))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn scheduling_policy_reaches_child_and_descendant() {
        let mut child = Command::new(std::env::current_exe().unwrap());
        child
            .args([
                "--exact",
                "background_work::tests::child_policy_probe",
                "--nocapture",
            ])
            .env("KERNELCODE_PRIORITY_PROBE", "1");
        configure_child(&mut child);
        let output = child.output().unwrap();
        assert!(
            output.status.success(),
            "{} {}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }

    #[test]
    fn child_policy_probe() {
        if std::env::var("KERNELCODE_PRIORITY_PROBE").as_deref() != Ok("1") {
            return;
        }
        // SAFETY: `getpriority` takes no pointers; PRIO_PROCESS 0 names the calling process.
        assert!(unsafe { libc::getpriority(libc::PRIO_PROCESS, 0) } >= 10);
        // The descendant has to inherit it too. A grandchild of the same
        // binary answers for itself: asking a shell to report its own
        // priority through `ps` needs a parse of external output, and `ps`
        // can come back empty under load, which failed the suite at random.
        let mut grandchild = Command::new(std::env::current_exe().unwrap());
        grandchild
            .args([
                "--exact",
                "background_work::tests::grandchild_policy_probe",
                "--nocapture",
            ])
            .env("KERNELCODE_PRIORITY_PROBE", "1");
        let output = grandchild.output().unwrap();
        assert!(
            output.status.success(),
            "{} {}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }

    /// Times `git rev-parse` spawns with and without the `pre_exec` priority
    /// hook, three alternating rounds of 200, and prints the per-call median.
    /// Ignored by default: `cargo test git_spawn_pre_exec_bench -- --ignored
    /// --nocapture`.
    #[test]
    #[ignore]
    fn git_spawn_pre_exec_bench() {
        use std::process::Stdio;
        use std::time::{Duration, Instant};

        if Command::new("git").arg("--version").output().is_err() {
            eprintln!("git-spawn-bench: skipped (git not found)");
            return;
        }

        fn batch(hooked: bool, runs: u32) -> Duration {
            let started = Instant::now();
            for _ in 0..runs {
                let mut child = Command::new("git");
                child
                    .args(["rev-parse", "--git-dir"])
                    .current_dir(env!("CARGO_MANIFEST_DIR"))
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null());
                if hooked {
                    configure_child(&mut child);
                }
                let status = child.status().expect("spawn git");
                assert!(status.success());
            }
            started.elapsed()
        }

        let median_ms = |runs: &[Duration]| {
            let mut per_call: Vec<f64> = runs
                .iter()
                .map(|elapsed| elapsed.as_secs_f64() * 1000.0 / 200.0)
                .collect();
            per_call.sort_by(f64::total_cmp);
            per_call[per_call.len() / 2]
        };

        // Warm the binary and the page cache for both paths before timing.
        let _ = batch(false, 20);
        let _ = batch(true, 20);

        let mut plain = Vec::new();
        let mut hooked = Vec::new();
        for round in 0..3 {
            if round % 2 == 0 {
                plain.push(batch(false, 200));
                hooked.push(batch(true, 200));
            } else {
                hooked.push(batch(true, 200));
                plain.push(batch(false, 200));
            }
        }
        println!(
            "git-spawn-bench: plain={:.3} ms/call hooked={:.3} ms/call over 3x200 spawns",
            median_ms(&plain),
            median_ms(&hooked)
        );
    }

    /// Runs only as the grandchild of `child_policy_probe`: it reports the
    /// priority it inherited, without any external command in the way.
    #[test]
    fn grandchild_policy_probe() {
        if std::env::var("KERNELCODE_PRIORITY_PROBE").as_deref() != Ok("1") {
            return;
        }
        // SAFETY: `getpriority` takes no pointers; PRIO_PROCESS 0 names the calling process.
        assert!(unsafe { libc::getpriority(libc::PRIO_PROCESS, 0) } >= 10);
    }
}
