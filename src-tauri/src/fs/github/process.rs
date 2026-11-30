//! `gh` CLI process plumbing: command construction, output capture and the
//! shared rate-limit backoff used by every GitHub request.

use std::io::ErrorKind;
use std::path::Path;
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::error::AppResult;

/// Best-effort variant for optional probes (PR status, repository URL, remote
/// discovery). Those callers return `Option`/`bool`, so a missing `gh`, a failed
/// command or empty output deliberately collapses to `None`; the error is
/// discarded here and must not fail an unrelated command.
pub(crate) fn gh_stdout(root: &Path, args: &[&str]) -> Option<String> {
    gh_run(root, args, false).ok()
}

pub(crate) fn gh_checked(root: &Path, args: &[&str]) -> AppResult<String> {
    gh_run(root, args, false)
}

pub(crate) struct GitHubRateLimitBackoff {
    pub(crate) until: SystemTime,
    error: String,
}

// Shared by all webviews, including background Inbox and PR checks requests.
// Poison policy: a poisoned slot is treated as "no cached backoff" and the call
// proceeds. The mutex only holds a local hint — GitHub enforces the real quota
// server-side — so a panic elsewhere must not turn every `gh` call into an
// error, and a poisoned slot is never trusted to suppress a request.
static GITHUB_RATE_LIMIT_BACKOFF: Mutex<Option<GitHubRateLimitBackoff>> = Mutex::new(None);

pub(crate) fn gh_run(root: &Path, args: &[&str], allow_empty: bool) -> AppResult<String> {
    gh_with_backoff(
        &GITHUB_RATE_LIMIT_BACKOFF,
        args,
        allow_empty,
        |args, allow_empty| gh_run_raw(root, args, allow_empty),
    )
}

pub(crate) fn github_rate_limit_error(
    backoff: &mut Option<GitHubRateLimitBackoff>,
    now: SystemTime,
) -> Option<String> {
    if let Some(active) = backoff.as_ref().filter(|active| now < active.until) {
        return Some(active.error.clone());
    }
    *backoff = None;
    None
}

pub(crate) fn gh_with_backoff(
    backoff: &Mutex<Option<GitHubRateLimitBackoff>>,
    args: &[&str],
    allow_empty: bool,
    mut run: impl FnMut(&[&str], bool) -> AppResult<String>,
) -> AppResult<String> {
    if let Ok(mut slot) = backoff.lock() {
        if let Some(error) = github_rate_limit_error(&mut slot, SystemTime::now()) {
            return Err(error.into());
        }
    }
    let result = run(args, allow_empty);
    let Err(error) = &result else {
        return result;
    };
    let message = error.to_string().to_lowercase();
    let primary = message.contains("api rate limit") && message.contains("exceeded");
    let secondary = message.contains("secondary rate limit") || message.contains("abuse detection");
    if !primary && !secondary {
        return result;
    }
    // Stop other requests immediately and resolve the reset once. If GitHub
    // cannot return it, retry after a minute rather than hammering the API.
    if let Ok(mut slot) = backoff.lock() {
        if github_rate_limit_error(&mut slot, SystemTime::now()).is_some() {
            return result;
        }
        *slot = Some(GitHubRateLimitBackoff {
            until: SystemTime::now() + Duration::from_secs(60),
            error: error.to_string(),
        });
    } else {
        return result;
    }
    if primary && message.contains("graphql") {
        // The REST /rate_limit endpoint can disagree with the live GraphQL
        // quota. Query the same resource that reported the exhausted budget.
        let reset = run(
            &[
                "api",
                "graphql",
                "-f",
                "query=query { rateLimit { remaining resetAt } }",
            ],
            false,
        )
        .and_then(|json| parse_github_rate_limit_backoff(&json));
        if let Ok(reset) = reset {
            if let Ok(mut slot) = backoff.lock() {
                match reset {
                    // The authoritative probe says the quota is available
                    // again, so the temporary pause can be lifted.
                    None => *slot = None,
                    Some(until) if until > SystemTime::now() => {
                        *slot = Some(GitHubRateLimitBackoff {
                            until,
                            error: error.to_string(),
                        });
                    }
                    // A `resetAt` at or before "now" (clock skew, or a probe
                    // answered just after the reset) must not clear the guard:
                    // that would let queued webviews hit the API immediately
                    // after a rate-limit error. Keep the 60s fallback instead.
                    Some(_) => {}
                }
            }
        }
    }
    result
}

pub(crate) fn parse_github_rate_limit_backoff(json: &str) -> AppResult<Option<SystemTime>> {
    let response: serde_json::Value =
        serde_json::from_str(json).map_err(|error| error.to_string())?;
    let rate = &response["data"]["rateLimit"];
    let remaining = rate["remaining"]
        .as_u64()
        .ok_or("GitHub did not return its remaining quota")?;
    if remaining > 0 {
        return Ok(None);
    }
    let reset = rate["resetAt"]
        .as_str()
        .ok_or("GitHub did not return its rate-limit reset")?;
    let reset = time::OffsetDateTime::parse(reset, &time::format_description::well_known::Rfc3339)
        .map_err(|error| error.to_string())?
        .unix_timestamp();
    let seconds = u64::try_from(reset).map_err(|error| error.to_string())?;
    UNIX_EPOCH
        .checked_add(Duration::from_secs(seconds.saturating_add(1)))
        .map(Some)
        .ok_or_else(|| "Invalid GitHub rate-limit reset".into())
}

pub(crate) fn gh_run_raw(root: &Path, args: &[&str], allow_empty: bool) -> AppResult<String> {
    // R9.7: a relative PATH entry makes `resolve_gui_binary` return something
    // like `./gh`. Because the child is started with `current_dir(root)`, that
    // would execute `root/gh` — a binary planted in a cloned repository.
    // Anchor the path against *our* cwd before changing directories, without
    // following symlinks: `/snap/bin/gh` must stay `gh`, not become `snap`.
    let program = crate::harness::resolve_gui_binary("gh")
        .and_then(|program| crate::harness::pin_gui_binary(&program))
        .ok_or_else(|| "GitHub CLI (`gh`) is not installed.".to_string())?;
    let mut cmd = Command::new(&program);
    cmd.current_dir(root)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_PAGER", "cat")
        .env("GIT_PAGER", "cat");
    crate::harness::apply_gui_env(&mut cmd);
    let output = cmd.output().map_err(|error| {
        if error.kind() == ErrorKind::NotFound {
            "GitHub CLI (`gh`) is not installed.".to_string()
        } else {
            error.to_string()
        }
    })?;
    if output.status.success() {
        let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if text.is_empty() {
            if allow_empty {
                return Ok(String::new());
            }
            return Err("gh returned no output".into());
        }
        return Ok(text);
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let detail = if !stderr.is_empty() {
        stderr
    } else if !stdout.is_empty() {
        stdout
    } else {
        format!("gh {} failed", args.join(" "))
    };
    Err(detail.into())
}
