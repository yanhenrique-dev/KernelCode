//! Path helpers shared by the filesystem, Git and session layers.

use std::path::{Component, Path, PathBuf};

use crate::dirs_home;
use crate::error::AppResult;

pub(crate) fn expand_home(path: &str) -> PathBuf {
    if path == "~" {
        return dirs_home()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(path));
    }
    let rest = path.strip_prefix("~/");
    if let Some(rest) = rest {
        if let Some(home) = dirs_home() {
            return PathBuf::from(home).join(rest);
        }
    }
    PathBuf::from(path)
}

pub(crate) fn path_to_js(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Roots too broad to index. Walking a home root is never useful for Quick
/// Open — it buries project files under tens of thousands of dotfiles and
/// caches.
pub(super) fn is_indexable_root(root: &Path) -> bool {
    if root.parent().is_none() {
        return false;
    }
    let too_broad = [dirs_home().map(PathBuf::from), Some(PathBuf::from("/home"))];
    !too_broad
        .iter()
        .flatten()
        .any(|broad| root == broad.as_path())
}

/// Normalize a Git path without resolving it against the filesystem.
pub(super) fn normalize_diff_path(path: &str) -> String {
    if path.is_empty() {
        return String::new();
    }
    // No `trim()`: paths from `git diff -z` are literal bytes, so a leading or
    // trailing space/tab is part of the filename. Trimming it could make a
    // caller discard or open a different file. Callers still validate the
    // normalized value (empty, separators, `..`, root prefix).
    let path = if let Some((_, new)) = path.split_once(" => ") {
        new.trim_end_matches('}')
    } else {
        path
    };
    path_to_js(Path::new(path))
}

/// Validate a repository-relative path and return its normalized form.
pub(crate) fn resolve_repo_path(root: &Path, relative: &str) -> AppResult<String> {
    let relative = normalize_diff_path(relative);
    if relative.is_empty()
        || relative.starts_with('/')
        || relative
            .split('/')
            .any(|part| part.is_empty() || part == "..")
    {
        return Err("Invalid path".into());
    }
    // `Path::components` knows the host's separators and prefixes. On Windows
    // `..\secret` becomes ParentDir and `C:\secret` becomes Prefix/RootDir, so
    // both are rejected before a caller joins them onto the repository root.
    // The plain `/` check above alone let those escape on Windows. A backslash
    // inside a Unix filename stays a Normal component and is still accepted.
    if Path::new(&relative)
        .components()
        .any(|part| !matches!(part, Component::Normal(_) | Component::CurDir))
    {
        return Err("Invalid path".into());
    }
    let abs = root.join(&relative);
    if !abs.starts_with(root) {
        return Err("Invalid path".into());
    }
    Ok(relative)
}

/// Repository name inferred from an HTTPS, SSH or Git URL.
pub(crate) fn git_url_repo_name(url: &str) -> Option<String> {
    let trimmed = url.trim().trim_end_matches('/').trim_end_matches(".git");
    let name = trimmed.rsplit(['/', ':']).next().unwrap_or("").trim();
    if name.is_empty() || name == "." || name == ".." || name.contains(['\\', '/']) {
        return None;
    }
    Some(name.to_string())
}

#[cfg(all(test, unix))]
#[test]
fn preserves_unix_backslash_filenames() {
    assert_eq!(path_to_js(Path::new(r"/tmp/a\b.txt")), r"/tmp/a\b.txt");
    assert_eq!(expand_home(r"~\literal"), PathBuf::from(r"~\literal"));
}

#[test]
fn infers_repository_names_from_common_urls() {
    assert_eq!(
        git_url_repo_name("https://github.com/acme/kernelcode.git").as_deref(),
        Some("kernelcode")
    );
    assert_eq!(
        git_url_repo_name("git@github.com:acme/kernelcode.git").as_deref(),
        Some("kernelcode")
    );
    assert_eq!(
        git_url_repo_name("ssh://git@example.com/team/project/").as_deref(),
        Some("project")
    );
    assert_eq!(git_url_repo_name("https://github.com/acme/.git"), None);
    assert_eq!(git_url_repo_name("https://github.com/acme/.."), None);
}
