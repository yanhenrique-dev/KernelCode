use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::issues::{
    parse_todos, parse_work_item_details, parse_work_item_thread, parse_work_items,
};
use super::merge_requests::{gitlab_mr_diff_for, parse_mr_diff};
use super::model::GitlabConfig;
use super::remote::{
    encode_path_component, normalize_gitlab_url, project_from_remote, validate_repo,
};

#[cfg(unix)]
mod planted_git {
    use std::path::{Path, PathBuf};
    use std::process::Command;
    use std::sync::atomic::{AtomicU64, Ordering};

    static NEXT_DIR: AtomicU64 = AtomicU64::new(0);

    pub(super) struct TempRepo(PathBuf);

    impl TempRepo {
        pub(super) fn new(label: &str) -> Self {
            let dir = std::env::temp_dir().join(format!(
                "kernel-{label}-{}-{}",
                std::process::id(),
                NEXT_DIR.fetch_add(1, Ordering::Relaxed)
            ));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        pub(super) fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempRepo {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn is_executable(path: &Path) -> bool {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(path)
            .map(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
            .unwrap_or(false)
    }

    /// The real git, looked up only in absolute PATH entries so the planted
    /// binary in the temporary repository cannot be picked by mistake.
    pub(super) fn real_git() -> PathBuf {
        std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
            .filter(|dir| dir.is_absolute())
            .map(|dir| dir.join("git"))
            .find(|candidate| is_executable(candidate))
            .expect("git must be installed for the remote detection tests")
    }

    pub(super) fn init_repo(root: &Path, git: &Path, remote: &str) {
        for args in [
            &["init", "--quiet"][..],
            &["remote", "add", "origin", remote][..],
        ] {
            let output = Command::new(git)
                .args(args)
                .current_dir(root)
                .env("GIT_CONFIG_NOSYSTEM", "1")
                .env("GIT_CONFIG_GLOBAL", "/dev/null")
                .output()
                .expect("real git should run");
            assert!(
                output.status.success(),
                "git {args:?} failed: {}",
                String::from_utf8_lossy(&output.stderr)
            );
        }
    }

    /// A repository-controlled `git` that records its execution in the
    /// repository and fails, mimicking a binary planted in a cloned project.
    pub(super) fn plant_fake_git(root: &Path) {
        use std::os::unix::fs::PermissionsExt;

        let fake = root.join("git");
        std::fs::write(
            &fake,
            b"#!/bin/sh\nprintf planted > planted-git-ran\nexit 1\n",
        )
        .unwrap();
        std::fs::set_permissions(&fake, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    pub(super) fn relative_path_to(git: &Path) -> std::ffi::OsString {
        let git_dir = git.parent().expect("git should have a parent directory");
        std::env::join_paths([Path::new("."), git_dir]).expect("PATH should join")
    }
}

fn serve_gitlab(responses: Vec<(u16, Value)>) -> (GitlabConfig, thread::JoinHandle<Vec<String>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let config = GitlabConfig {
        url: format!("http://{}/gitlab", listener.local_addr().unwrap()),
        token: "test-token".into(),
    };
    let server = thread::spawn(move || {
        let mut requests = Vec::new();
        for (status, body) in responses {
            let deadline = Instant::now() + Duration::from_secs(3);
            let mut stream = loop {
                match listener.accept() {
                    Ok((stream, _)) => break stream,
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        if Instant::now() >= deadline {
                            return requests;
                        }
                        thread::sleep(Duration::from_millis(5));
                    }
                    Err(error) => panic!("{error}"),
                }
            };
            stream.set_nonblocking(false).unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(3)))
                .unwrap();
            let mut reader = BufReader::new(&mut stream);
            let mut request = String::new();
            reader.read_line(&mut request).unwrap();
            requests.push(request.trim().to_string());
            loop {
                let mut header = String::new();
                if reader.read_line(&mut header).unwrap() == 0 || header == "\r\n" {
                    break;
                }
            }
            let body = body.to_string();
            write!(
                stream,
                "HTTP/1.1 {status} Test\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
        }
        requests
    });
    (config, server)
}

fn mr_diff_rows() -> Value {
    json!([{
        "old_path": "src/old.ts",
        "new_path": "src/new.ts",
        "renamed_file": true,
        "diff": "@@ -1 +1 @@\n-old\n+new\n"
    }])
}

#[test]
fn mr_diff_falls_back_to_changes_on_older_gitlab() {
    let (config, server) = serve_gitlab(vec![
        (404, json!({"error": "404 Not Found"})),
        (200, json!({"changes": mr_diff_rows(), "overflow": true})),
    ]);
    let result = gitlab_mr_diff_for(&config, "acme/platform/web", 9);
    let requests = server.join().unwrap();
    let diff = result.expect("Code tab should load diffs from older GitLab instances");
    assert_eq!(diff.files.len(), 1);
    assert_eq!(diff.files[0].path, "src/new.ts");
    assert_eq!((diff.additions, diff.deletions), (1, 1));
    assert!(diff.patch.contains("rename from src/old.ts"));
    assert!(diff.truncated);
    assert_eq!(
        requests,
        [
            "GET /gitlab/api/v4/projects/acme%2Fplatform%2Fweb/merge_requests/9/diffs?per_page=100 HTTP/1.1",
            "GET /gitlab/api/v4/projects/acme%2Fplatform%2Fweb/merge_requests/9/changes HTTP/1.1",
        ]
    );
}

#[test]
fn mr_diff_prefers_modern_endpoint() {
    let (config, server) = serve_gitlab(vec![(200, mr_diff_rows())]);
    let diff = gitlab_mr_diff_for(&config, "acme/web", 9).unwrap();
    assert_eq!(diff.files.len(), 1);
    assert!(!diff.truncated);
    assert_eq!(server.join().unwrap().len(), 1);
}

#[test]
fn mr_diff_does_not_fall_back_on_other_http_errors() {
    for status in [401, 403, 429, 500] {
        let (config, server) = serve_gitlab(vec![(status, json!({"message": "Upstream error"}))]);
        let error = gitlab_mr_diff_for(&config, "acme/web", 9).unwrap_err();
        let expected = if status == 401 || status == 403 {
            "GitLab access token is invalid or lacks permission"
        } else {
            "Upstream error"
        };
        assert_eq!(error.to_string(), expected);
        assert_eq!(server.join().unwrap().len(), 1);
    }
}

#[test]
fn normalizes_host_and_api_suffix() {
    assert_eq!(normalize_gitlab_url("").unwrap(), "https://gitlab.com");
    assert_eq!(
        normalize_gitlab_url("gitlab.example.com/").unwrap(),
        "https://gitlab.example.com"
    );
    assert_eq!(
        normalize_gitlab_url("https://gitlab.example.com/api/v4").unwrap(),
        "https://gitlab.example.com"
    );
    assert!(normalize_gitlab_url("ftp://gitlab.example.com").is_err());
    assert!(normalize_gitlab_url("https://user@host").is_err());
    assert!(normalize_gitlab_url("https://host/../admin").is_err());
}

#[test]
fn requires_https_except_for_loopback() {
    assert_eq!(
        normalize_gitlab_url("https://gitlab.example.com").unwrap(),
        "https://gitlab.example.com"
    );
    assert_eq!(
        normalize_gitlab_url("http://localhost:8080").unwrap(),
        "http://localhost:8080"
    );
    assert_eq!(
        normalize_gitlab_url("http://localhost").unwrap(),
        "http://localhost"
    );
    assert_eq!(
        normalize_gitlab_url("http://localhost:8080/api/v4/").unwrap(),
        "http://localhost:8080"
    );
    assert_eq!(
        normalize_gitlab_url("http://[::1]").unwrap(),
        "http://[::1]"
    );
    assert_eq!(
        normalize_gitlab_url("http://127.0.0.1:3000").unwrap(),
        "http://127.0.0.1:3000"
    );
    assert_eq!(
        normalize_gitlab_url("http://127.0.0.2:8080").unwrap(),
        "http://127.0.0.2:8080"
    );
    assert_eq!(
        normalize_gitlab_url("http://[::1]:8080").unwrap(),
        "http://[::1]:8080"
    );
    for url in [
        "http://gitlab.example.com",
        "http://192.168.1.10",
        "http://10.0.0.5:8080",
        "http://localhost.evil.com",
    ] {
        assert_eq!(
            normalize_gitlab_url(url).unwrap_err().to_string(),
            "GitLab URL must use HTTPS (HTTP only for loopback)"
        );
    }
}

#[test]
fn rejects_http_remotes_outside_loopback() {
    assert_eq!(
        project_from_remote(
            "http://127.0.0.1:3000/acme/web.git",
            "http://127.0.0.1:3000"
        )
        .as_deref(),
        Some("acme/web")
    );
    assert!(project_from_remote(
        "http://gitlab.example.com/acme/web.git",
        "https://gitlab.example.com"
    )
    .is_none());
    assert!(project_from_remote(
        "http://192.168.1.10/acme/web.git",
        "https://gitlab.example.com"
    )
    .is_none());
}

#[test]
fn reads_https_and_ssh_project_remotes() {
    assert_eq!(
        project_from_remote(
            "https://gitlab.example.com/acme/platform/web.git",
            "https://gitlab.example.com"
        )
        .as_deref(),
        Some("acme/platform/web")
    );
    assert_eq!(
        project_from_remote(
            "git@gitlab.example.com:acme/web.git",
            "https://gitlab.example.com"
        )
        .as_deref(),
        Some("acme/web")
    );
    assert_eq!(
        project_from_remote(
            "ssh://git@gitlab.example.com/acme/web.git",
            "https://gitlab.example.com"
        )
        .as_deref(),
        Some("acme/web")
    );
    assert!(
        project_from_remote("git@github.com:acme/web.git", "https://gitlab.example.com").is_none()
    );
}

#[test]
fn reads_relative_url_root_remotes() {
    assert_eq!(
        project_from_remote(
            "https://code.example.com/gitlab/acme/web.git",
            "https://code.example.com/gitlab"
        )
        .as_deref(),
        Some("acme/web")
    );
    assert!(project_from_remote(
        "https://code.example.com/gitlab-old/acme/web.git",
        "https://code.example.com/gitlab"
    )
    .is_none());
}

#[cfg(unix)]
#[test]
fn repo_resolution_rejects_a_cleartext_http_remote() {
    let git = planted_git::real_git();
    let repo = planted_git::TempRepo::new("gitlab-r3-02");
    planted_git::init_repo(
        repo.path(),
        &git,
        "http://gitlab.example.com/acme/platform/web.git",
    );

    let error = super::remote::gitlab_repo_for(repo.path(), "https://gitlab.example.com")
        .expect_err("an HTTP remote must not identify the GitLab project");
    assert_eq!(
        error.to_string(),
        "No GitLab remote matches the configured host"
    );
}

#[test]
fn encodes_project_path_for_api() {
    assert_eq!(
        encode_path_component("acme/platform web"),
        "acme%2Fplatform%20web"
    );
}

#[test]
fn parses_issue_and_merge_request_fields() {
    let rows = json!([{
        "iid": 9,
        "title": "Draft: Improve login",
        "web_url": "https://gitlab.example.com/acme/web/-/merge_requests/9",
        "state": "opened",
        "updated_at": "2026-09-09T10:00:00Z",
        "labels": [{ "name": "bug", "color": "#ff0000" }],
        "assignees": [{ "username": "maya", "avatar_url": "https://gitlab.example.com/uploads/maya.png" }]
    }]);
    let items = parse_work_items(&rows, "pr", "acme/web").unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].kind, "pr");
    assert_eq!(items[0].state, "open");
    assert!(items[0].draft);
    assert_eq!(items[0].labels[0].color, "ff0000");
    assert_eq!(items[0].assignees[0].login, "maya");
    assert!(items[0].attention_reason.is_empty());
}

#[test]
fn parses_pending_todo_targets_across_projects() {
    let rows = json!([{
        "action_name": "mentioned",
        "created_at": "2026-09-12T17:28:07Z",
        "target_url": "https://gitlab.example.com/acme/platform/-/issues/193",
        "project": { "path_with_namespace": "acme/platform" },
        "target": {
            "iid": 193,
            "title": "Global inbox",
            "state": "opened",
            "updated_at": "2026-09-12T17:28:00Z",
            "labels": ["feature"],
            "assignees": [{ "username": "maya" }]
        }
    }]);
    let items = parse_todos(&rows, "issue").unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].repo, "acme/platform");
    assert_eq!(items[0].number, 193);
    assert_eq!(items[0].url, rows[0]["target_url"]);
    assert_eq!(items[0].attention_reason, "mentioned");
    assert_eq!(items[0].labels[0].name, "feature");
}

#[test]
fn validates_explicit_project_paths() {
    assert_eq!(validate_repo(" acme/platform ").unwrap(), "acme/platform");
    assert!(validate_repo("acme").is_err());
    assert!(validate_repo("../acme/platform").is_err());
}

#[test]
fn parses_details_and_comments() {
    let details = parse_work_item_details(
        &json!({
            "description": "Body",
            "author": { "username": "maya", "avatar_url": "https://example.com/maya.png" },
            "target_branch": "main",
            "source_branch": "feature"
        }),
        "pr",
    )
    .unwrap();
    assert_eq!(details.author, "maya");
    assert_eq!(details.base_ref_name, "main");
    assert_eq!(details.head_ref_name, "feature");

    let thread = parse_work_item_thread(
        &json!([
            { "id": 1, "body": "Started", "system": true },
            {
                "id": 2,
                "body": "Looks good",
                "created_at": "2026-09-09T10:00:00Z",
                "author": { "username": "ada" },
                "system": false
            }
        ]),
        "https://gitlab.example.com",
        "acme/web",
        "pr",
        9,
        true,
    )
    .unwrap();
    assert!(thread.truncated);
    assert_eq!(thread.comments.len(), 1);
    assert_eq!(thread.comments[0].author, "ada");
    assert_eq!(
        thread.comments[0].url,
        "https://gitlab.example.com/acme/web/-/merge_requests/9#note_2"
    );
}

#[cfg(unix)]
#[test]
fn reads_remote_without_running_a_git_planted_in_the_repository() {
    use std::process::Command;

    let git = planted_git::real_git();
    let repo = planted_git::TempRepo::new("gitlab-r3-03");
    // The app process itself never runs from the project directory; give the
    // helper an empty cwd so `PATH=.` cannot resolve anything from there.
    let cwd = planted_git::TempRepo::new("gitlab-r3-03-cwd");
    planted_git::init_repo(
        repo.path(),
        &git,
        "https://gitlab.example.com/acme/platform/web.git",
    );
    planted_git::plant_fake_git(repo.path());

    // `PATH=.:/real/git/dir` is the trigger: the child starts in the project,
    // so an unpinned `Command::new("git")` runs the planted executable.
    let output = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "--ignored",
            "gitlab::tests::planted_git_helper",
            "--nocapture",
        ])
        .current_dir(cwd.path())
        .env("PATH", planted_git::relative_path_to(&git))
        .env("KERNEL_R3_03_REPO", repo.path())
        .env("KERNEL_R3_03_URL", "https://gitlab.example.com")
        .output()
        .expect("the helper test process should start");
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    assert!(
        !repo.path().join("planted-git-ran").exists(),
        "a repository-controlled git was executed\nstdout: {stdout}\nstderr: {stderr}"
    );
    assert!(
        output.status.success(),
        "the real git should resolve the remote\nstdout: {stdout}\nstderr: {stderr}"
    );
}

/// Runs in a child test process with the hostile PATH, so changing `PATH`
/// never affects tests running in parallel in the parent process.
#[cfg(unix)]
#[test]
#[ignore = "spawned by reads_remote_without_running_a_git_planted_in_the_repository"]
fn planted_git_helper() {
    let Some(root) = std::env::var_os("KERNEL_R3_03_REPO") else {
        return;
    };
    let root = std::path::PathBuf::from(root);
    let url = std::env::var("KERNEL_R3_03_URL").unwrap();
    let repo = super::remote::gitlab_repo_for(&root, &url)
        .expect("the real git should read the repository remote");
    assert_eq!(repo, "acme/platform/web");
}

#[test]
fn builds_merge_request_diff() {
    let diff = parse_mr_diff(
        &json!([{
            "old_path": "src/old.ts",
            "new_path": "src/new.ts",
            "renamed_file": true,
            "diff": "@@ -1 +1 @@\n-old\n+new\n"
        }]),
        false,
    )
    .unwrap();
    assert_eq!(diff.additions, 1);
    assert_eq!(diff.deletions, 1);
    assert_eq!(diff.files[0].path, "src/new.ts");
    assert!(diff.patch.contains("rename from src/old.ts"));
    assert!(diff.patch.contains("@@ -1 +1 @@"));
}
