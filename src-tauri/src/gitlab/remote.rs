//! GitLab host, API path and project resolution.
//!
//! The normalization here is what makes a configured URL safe to join with
//! `/api/v4` paths, and what lets `git config --get-regexp` remotes match the
//! configured host instead of trusting any `gitlab`-looking remote.

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::error::{AppError, AppResult};

pub(super) const DEFAULT_GITLAB_URL: &str = "https://gitlab.com";

pub(super) fn normalize_gitlab_url(raw: &str) -> AppResult<String> {
    let raw = raw.trim();
    let raw = if raw.is_empty() {
        DEFAULT_GITLAB_URL
    } else {
        raw
    };
    if raw.contains("://") && !raw.starts_with("https://") && !raw.starts_with("http://") {
        return Err("GitLab URL must use HTTP or HTTPS".into());
    }
    let value = if raw.starts_with("https://") || raw.starts_with("http://") {
        raw.to_string()
    } else {
        format!("https://{raw}")
    };
    let (scheme, rest) = value
        .split_once("://")
        .ok_or_else(|| "GitLab URL must use HTTP or HTTPS".to_string())?;
    let path = rest.split_once('/').map(|(_, path)| path).unwrap_or("");
    if rest.is_empty()
        || rest.starts_with('/')
        || rest.contains('@')
        || rest.contains('?')
        || rest.contains('#')
        || rest.contains('\\')
        || rest.chars().any(char::is_whitespace)
        || path.split('/').any(|segment| {
            matches!(
                segment.to_ascii_lowercase().as_str(),
                "." | ".." | "%2e" | "%2e%2e" | "%2e." | ".%2e"
            )
        })
    {
        return Err("GitLab URL is invalid".into());
    }
    // The PAT travels in the `PRIVATE-TOKEN` header on every request, so a
    // public HTTP host would leak it in clear text. Loopback is the only HTTP
    // exception, matching the remote connection endpoint rule.
    if scheme == "http" && !is_loopback_http_url(&value)? {
        return Err("GitLab URL must use HTTPS (HTTP only for loopback)".into());
    }
    let normalized = value.trim_end_matches('/');
    let normalized = normalized.strip_suffix("/api/v4").unwrap_or(normalized);
    Ok(normalized.trim_end_matches('/').to_string())
}

fn is_loopback_http_url(value: &str) -> AppResult<bool> {
    let url = url::Url::parse(value).map_err(|_| "GitLab URL is invalid")?;
    Ok(url.host().is_some_and(host_is_loopback))
}

fn host_is_loopback(host: url::Host<&str>) -> bool {
    match host {
        url::Host::Domain(host) => host.eq_ignore_ascii_case("localhost"),
        url::Host::Ipv4(host) => host.is_loopback(),
        url::Host::Ipv6(host) => host.is_loopback(),
    }
}

pub(super) fn encode_path_component(value: &str) -> String {
    let mut encoded = String::new();
    for byte in value.as_bytes() {
        if byte.is_ascii_alphanumeric() || matches!(*byte, b'-' | b'_' | b'.' | b'~') {
            encoded.push(*byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

pub(super) fn resource_for_kind(kind: &str) -> &'static str {
    if kind == "pr" {
        "merge_requests"
    } else {
        "issues"
    }
}

pub(super) fn item_path(repo: &str, kind: &str, number: i64) -> String {
    format!(
        "/projects/{}/{}/{number}",
        encode_path_component(repo),
        resource_for_kind(kind)
    )
}

pub(super) fn note_url(base_url: &str, repo: &str, kind: &str, number: i64, id: i64) -> String {
    let item = resource_for_kind(kind);
    format!(
        "{}/{repo}/-/{item}/{number}#note_{id}",
        base_url.trim_end_matches('/')
    )
}

pub(super) fn validate_kind(kind: &str) -> AppResult<()> {
    if kind == "issue" || kind == "pr" {
        Ok(())
    } else {
        Err("Unknown GitLab task kind".into())
    }
}

pub(super) fn validate_item(kind: &str, number: i64) -> AppResult<()> {
    validate_kind(kind)?;
    if number <= 0 {
        return Err("Invalid GitLab item number".into());
    }
    Ok(())
}

pub(super) fn validate_repo(repo: &str) -> AppResult<String> {
    let repo = repo.trim();
    if valid_project_path(repo) {
        Ok(repo.to_string())
    } else {
        Err("Invalid GitLab project".into())
    }
}

pub(super) fn valid_project_path(path: &str) -> bool {
    let parts: Vec<&str> = path.split('/').collect();
    parts.len() >= 2
        && parts.iter().all(|part| {
            !part.is_empty()
                && *part != "."
                && *part != ".."
                && !part.chars().any(char::is_whitespace)
                && !part.contains(['?', '#', '\\'])
        })
}

/// Builds the git command used to read remotes.
///
/// `Command::new("git")` resolves the program against the child's PATH after
/// `current_dir(root)`, so a relative entry (`PATH=.:/usr/bin`) would run a
/// git planted in the repository. Resolve and pin the binary before changing
/// directories, keeping the `git_cmd` base (`core.fsmonitor=false`, GUI PATH,
/// `LC_ALL=C`) intact.
fn git_remote_command() -> AppResult<Command> {
    let program = crate::harness::resolve_gui_binary("git")
        .and_then(|program| crate::harness::pin_gui_binary(&program))
        .ok_or_else(|| "Could not run git".to_string())?;
    let base = crate::fs::git_cmd();
    let mut cmd = Command::new(program);
    cmd.args(base.get_args());
    for (key, value) in base.get_envs() {
        match value {
            Some(value) => cmd.env(key, value),
            None => cmd.env_remove(key),
        };
    }
    crate::background_work::configure_child(&mut cmd);
    Ok(cmd)
}

pub(super) fn gitlab_repo_for(root: &Path, gitlab_url: &str) -> AppResult<String> {
    let mut cmd = git_remote_command()?;
    let output = cmd
        .args(["config", "--get-regexp", r"^remote\..*\.url$"])
        .current_dir(root)
        .output()
        .map_err(|_| "Could not run git".to_string())?;
    if !output.status.success() && output.status.code() != Some(1) {
        return Err("Could not read git remotes".into());
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut matches = Vec::new();
    for line in stdout.lines() {
        let Some((name, remote)) = line.split_once(char::is_whitespace) else {
            continue;
        };
        if let Some(repo) = project_from_remote(remote.trim(), gitlab_url) {
            matches.push((name == "remote.origin.url", repo));
        }
    }
    matches
        .iter()
        .find(|(origin, _)| *origin)
        .or_else(|| matches.first())
        .map(|(_, repo)| repo.clone())
        .ok_or_else(|| "No GitLab remote matches the configured host".to_string())
        .map_err(AppError::from)
}

pub(super) fn project_from_remote(remote: &str, gitlab_url: &str) -> Option<String> {
    let configured = configured_remote(gitlab_url)?;
    let (authority, mut path) = remote_authority_path(remote)?;
    if host_without_port(&authority) != host_without_port(&configured.authority) {
        return None;
    }
    path = path.trim_matches('/').to_string();
    let prefix = configured.path.trim_matches('/');
    if !prefix.is_empty() {
        path = path.strip_prefix(&format!("{prefix}/"))?.to_string();
    }
    if let Some(stripped) = path.strip_suffix(".git") {
        path = stripped.to_string();
    }
    if !valid_project_path(&path) {
        return None;
    }
    Some(path)
}

struct ConfiguredRemote {
    authority: String,
    path: String,
}

fn configured_remote(url: &str) -> Option<ConfiguredRemote> {
    let normalized = normalize_gitlab_url(url).ok()?;
    let (_, rest) = normalized.split_once("://")?;
    let (authority, path) = rest.split_once('/').unwrap_or((rest, ""));
    Some(ConfiguredRemote {
        authority: authority.to_ascii_lowercase(),
        path: path.to_string(),
    })
}

fn remote_authority_path(remote: &str) -> Option<(String, String)> {
    let remote = remote.trim();
    if let Some((scheme, rest)) = remote.split_once("://") {
        let (authority, path) = rest.split_once('/')?;
        let authority = authority.rsplit('@').next()?.to_ascii_lowercase();
        // Match the configure-time rule: a public cleartext HTTP remote must
        // not identify the project, while an HTTP loopback instance still can.
        if scheme.eq_ignore_ascii_case("http") && !authority_is_loopback(&authority) {
            return None;
        }
        return Some((authority, path.to_string()));
    }
    let (user_host, path) = remote.split_once(':')?;
    let authority = user_host.rsplit('@').next()?.to_ascii_lowercase();
    Some((authority, path.to_string()))
}

fn authority_is_loopback(authority: &str) -> bool {
    url::Url::parse(&format!("http://{authority}"))
        .ok()
        .is_some_and(|url| url.host().is_some_and(host_is_loopback))
}

fn host_without_port(authority: &str) -> String {
    let authority = authority.trim().to_ascii_lowercase();
    if authority.starts_with('[') {
        return authority
            .split(']')
            .next()
            .map(|host| format!("{host}]"))
            .unwrap_or(authority);
    }
    authority
        .split(':')
        .next()
        .unwrap_or(&authority)
        .to_string()
}

pub(super) fn expand_home(input: &str) -> PathBuf {
    if input == "~" {
        return crate::dirs_home()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(input));
    }
    if let Some(rest) = input.strip_prefix("~/") {
        return crate::dirs_home()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("~"))
            .join(rest);
    }
    PathBuf::from(input)
}
