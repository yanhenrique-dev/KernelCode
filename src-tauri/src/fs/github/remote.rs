//! GitHub CLI status, repository lookup and remote resolution.
//!
//! The probes here answer "which repository is this checkout?" and "which
//! remote can fetch a missing commit?". Command flags, validation and error
//! wording stay exactly as the Tauri commands exposed them.

use std::path::Path;
use std::process::Command;

use serde::Deserialize;

use crate::error::AppResult;
use crate::fs::git::{git_remote_name, git_stdout, remote_name_is_usable};

use super::comments::split_github_repo;
use super::model::GitHubStatus;
use super::process::{gh_checked, gh_stdout};

pub(super) fn git_github_status_for() -> GitHubStatus {
    // A relative PATH entry (e.g. `./gh`) must be pinned to this process's cwd
    // before the command runs in a project. Do not canonicalize: following a
    // dispatcher symlink such as `/snap/bin/gh` would run `snap` instead.
    let Some(program) = crate::harness::resolve_gui_binary("gh")
        .and_then(|program| crate::harness::pin_gui_binary(&program))
    else {
        return GitHubStatus {
            connected: false,
            installed: false,
            authenticated: false,
        };
    };
    let mut cmd = Command::new(program);
    cmd.args(["auth", "status", "--active", "--hostname", "github.com"])
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_PAGER", "cat")
        .env("GIT_PAGER", "cat");
    crate::harness::apply_gui_env(&mut cmd);
    let authenticated = cmd
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false);
    GitHubStatus {
        connected: authenticated,
        installed: true,
        authenticated,
    }
}

pub(super) fn git_github_repo_for(root: &Path) -> AppResult<String> {
    let json = gh_checked(root, &["repo", "view", "--json", "nameWithOwner"])?;
    #[derive(Deserialize)]
    struct View {
        #[serde(rename = "nameWithOwner")]
        name_with_owner: String,
    }
    let view: View = serde_json::from_str(&json).map_err(|error| error.to_string())?;
    let slug = view.name_with_owner.trim();
    if slug.is_empty() || !slug.contains('/') {
        return Err("GitHub did not return a repository".into());
    }
    Ok(slug.to_string())
}

pub(super) fn git_github_repositories_for(root: &Path) -> AppResult<Vec<String>> {
    let json = gh_checked(root, &["repo", "view", "--json", "nameWithOwner,parent"])?;
    parse_github_repositories(&json)
}

pub(super) fn git_github_repo_permission_for(root: &Path, repo: &str) -> AppResult<String> {
    let (owner, name) = split_github_repo(repo)?;
    let repo = format!("{owner}/{name}");
    let json = gh_checked(root, &["repo", "view", &repo, "--json", "viewerPermission"])?;
    parse_github_repo_permission(&json)
}

pub(crate) fn parse_github_repo_permission(json: &str) -> AppResult<String> {
    #[derive(Deserialize)]
    struct View {
        #[serde(rename = "viewerPermission")]
        viewer_permission: String,
    }
    let view: View = serde_json::from_str(json).map_err(|error| error.to_string())?;
    let permission = view.viewer_permission.trim().to_uppercase();
    if !matches!(
        permission.as_str(),
        "ADMIN" | "MAINTAIN" | "WRITE" | "TRIAGE" | "READ"
    ) {
        return Err("GitHub returned an unknown repository permission".into());
    }
    Ok(permission)
}

pub(crate) fn parse_github_repositories(json: &str) -> AppResult<Vec<String>> {
    #[derive(Deserialize)]
    struct Owner {
        login: String,
    }
    #[derive(Deserialize)]
    struct Parent {
        name: String,
        owner: Owner,
    }
    #[derive(Deserialize)]
    struct View {
        #[serde(rename = "nameWithOwner")]
        name_with_owner: String,
        #[serde(default)]
        parent: Option<Parent>,
    }

    let view: View = serde_json::from_str(json).map_err(|error| error.to_string())?;
    let (owner, name) = split_github_repo(&view.name_with_owner)?;
    let mut repos = vec![format!("{owner}/{name}")];
    if let Some(parent) = view.parent {
        let parent = format!("{}/{}", parent.owner.login, parent.name);
        let (owner, name) = split_github_repo(&parent)?;
        let parent = format!("{owner}/{name}");
        if !repos[0].eq_ignore_ascii_case(&parent) {
            repos.push(parent);
        }
    }
    Ok(repos)
}

pub(crate) fn github_fetch_remote(root: &Path) -> Option<String> {
    if let Some(name) = gh_resolved_remote(root).filter(|name| remote_name_is_usable(name)) {
        return Some(name);
    }
    if let Some(name) = gh_repo_view_url(root)
        .and_then(|url| remote_matching_github_url(root, &url))
        .filter(|name| remote_name_is_usable(name))
    {
        return Some(name);
    }
    git_remote_name(root)
}

fn gh_resolved_remote(root: &Path) -> Option<String> {
    let listed = git_stdout(
        root,
        &["config", "--get-regexp", r"remote\..*\.gh-resolved"],
    )?;
    for line in listed.lines() {
        let key = line.split_whitespace().next()?;
        let name = key.strip_prefix("remote.")?.strip_suffix(".gh-resolved")?;
        if !name.is_empty() {
            return Some(name.to_string());
        }
    }
    None
}

fn gh_repo_view_url(root: &Path) -> Option<String> {
    let text = gh_stdout(root, &["repo", "view", "--json", "url"])?;
    serde_json::from_str::<serde_json::Value>(&text)
        .ok()?
        .get("url")?
        .as_str()
        .map(str::to_owned)
        .filter(|url| !url.trim().is_empty())
}

fn remote_matching_github_url(root: &Path, url: &str) -> Option<String> {
    let remotes = git_stdout(root, &["remote", "-v"])?;
    let wanted = normalize_github_remote_url(url);
    for line in remotes.lines() {
        let mut parts = line.split_whitespace();
        // One malformed `git remote -v` line must not hide every remote that
        // follows it.
        let (Some(name), Some(remote_url)) = (parts.next(), parts.next()) else {
            continue;
        };
        if normalize_github_remote_url(remote_url) == wanted {
            return Some(name.to_string());
        }
    }
    None
}

fn normalize_github_remote_url(url: &str) -> String {
    let trimmed = url.trim().trim_end_matches('/').trim_end_matches(".git");
    if let Some((_, rest)) = trimmed
        .split_once("github.com:")
        .or_else(|| trimmed.split_once("github.com/"))
    {
        return format!(
            "github.com/{}",
            rest.trim_start_matches('/').to_ascii_lowercase()
        );
    }
    trimmed.to_ascii_lowercase()
}
