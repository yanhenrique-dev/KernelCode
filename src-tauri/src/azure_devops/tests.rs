use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::thread;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

#[cfg(unix)]
use super::diff::create_secure_tmp_dir;
use super::diff::{
    git_unified_hunks, next_iteration_change_page, parse_git_diff_hunks,
    parse_iteration_change_list, sniff_content, FileContent,
};
use super::model::AzureDevOpsConfig;
use super::pull_requests::{
    azure_devops_mr_diff_for, latest_iteration_commits, normalize_pr_state, parse_pr,
    parse_pr_list, parse_pr_thread,
};
use super::remote::{
    normalize_azure_devops_url, percent_decode, project_repo_from_remote, validate_repo,
    wit_project,
};
use super::work_items::{parse_wit, parse_wit_thread, wit_wiql};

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

struct MockReply {
    status: u16,
    body: Vec<u8>,
    headers: Vec<(&'static str, String)>,
    hangup: bool,
}

impl MockReply {
    fn json(status: u16, body: Value) -> Self {
        Self {
            status,
            body: body.to_string().into_bytes(),
            headers: Vec::new(),
            hangup: false,
        }
    }

    fn text(status: u16, body: &str) -> Self {
        Self {
            status,
            body: body.as_bytes().to_vec(),
            headers: Vec::new(),
            hangup: false,
        }
    }

    fn with_header(mut self, name: &'static str, value: &str) -> Self {
        self.headers.push((name, value.to_string()));
        self
    }

    /// Accepts the request and closes the connection without a response,
    /// standing in for a timeout or a dropped transport.
    fn hangup() -> Self {
        Self {
            status: 0,
            body: Vec::new(),
            headers: Vec::new(),
            hangup: true,
        }
    }
}

/// Serves one scripted Azure DevOps response per request and records the
/// request lines, so the tests exercise the real HTTP and diff assembly path.
fn serve_azure(replies: Vec<MockReply>) -> (AzureDevOpsConfig, thread::JoinHandle<Vec<String>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let config = AzureDevOpsConfig {
        url: format!("http://{}", listener.local_addr().unwrap()),
        token: "test-token".into(),
    };
    let server = thread::spawn(move || {
        let mut requests = Vec::new();
        for reply in replies {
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
            if reply.hangup {
                drop(stream);
                continue;
            }
            let mut head = format!(
                "HTTP/1.1 {} Test\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n",
                reply.status,
                reply.body.len()
            );
            for (name, value) in reply.headers {
                head.push_str(&format!("{name}: {value}\r\n"));
            }
            head.push_str("\r\n");
            stream.write_all(head.as_bytes()).unwrap();
            stream.write_all(&reply.body).unwrap();
        }
        requests
    });
    (config, server)
}

fn pr_iterations(source: &str, base: &str) -> Value {
    json!({ "value": [{
        "id": 1,
        "sourceRefCommit": { "commitId": source },
        "commonRefCommit": { "commitId": base },
        "targetRefCommit": { "commitId": "target" }
    }]})
}

fn changed_files(paths: &[&str]) -> Value {
    json!({ "changeEntries": paths
        .iter()
        .map(|path| json!({
            "item": { "path": path, "isFolder": false },
            "changeType": "add"
        }))
        .collect::<Vec<_>>() })
}

#[test]
fn normalizes_organization_urls() {
    assert_eq!(
        normalize_azure_devops_url("myorg").unwrap(),
        "https://dev.azure.com/myorg"
    );
    assert_eq!(
        normalize_azure_devops_url("https://dev.azure.com/myorg/").unwrap(),
        "https://dev.azure.com/myorg"
    );
    assert_eq!(
        normalize_azure_devops_url("https://myorg.visualstudio.com").unwrap(),
        "https://dev.azure.com/myorg"
    );
    assert_eq!(
        normalize_azure_devops_url("https://dev.azure.com/myorg/_git/repo").unwrap(),
        "https://dev.azure.com/myorg"
    );
    assert_eq!(
        normalize_azure_devops_url("https://tfs.contoso.com:8080/tfs/DefaultCollection").unwrap(),
        "https://tfs.contoso.com:8080/tfs/DefaultCollection"
    );
    assert_eq!(
        normalize_azure_devops_url("https://tfs/tfs/DefaultCollection").unwrap(),
        "https://tfs/tfs/DefaultCollection"
    );
    assert!(normalize_azure_devops_url("").is_err());
    assert!(normalize_azure_devops_url("https://dev.azure.com").is_err());
    assert!(normalize_azure_devops_url("ftp://dev.azure.com/myorg").is_err());
    assert!(normalize_azure_devops_url("http://dev.azure.com/myorg").is_err());
    assert!(normalize_azure_devops_url("https://tfs.contoso.com:abc/tfs/col").is_err());
    assert!(normalize_azure_devops_url("https://user@tfs.contoso.com/tfs/col").is_err());
}

#[test]
fn reads_hosted_remotes() {
    let org = "https://dev.azure.com/acme";
    assert_eq!(
        project_repo_from_remote("https://dev.azure.com/acme/platform/_git/web.git", org)
            .as_deref(),
        Some("platform/web")
    );
    assert_eq!(
        project_repo_from_remote("https://user@dev.azure.com/acme/platform/_git/web", org)
            .as_deref(),
        Some("platform/web")
    );
    assert_eq!(
        project_repo_from_remote("https://acme.visualstudio.com/platform/_git/web.git", org)
            .as_deref(),
        Some("platform/web")
    );
    assert_eq!(
        project_repo_from_remote("git@ssh.dev.azure.com:v3/acme/platform/web", org).as_deref(),
        Some("platform/web")
    );
    assert!(project_repo_from_remote("git@github.com:acme/web.git", org).is_none());
    assert!(
        project_repo_from_remote("https://dev.azure.com/other/platform/_git/web", org).is_none()
    );
}

#[test]
fn parses_pull_request_rows() {
    let rows = json!({ "value": [{
        "pullRequestId": 12,
        "title": "Draft login",
        "status": "active",
        "isDraft": true,
        "creationDate": "2026-09-09T10:00:00Z",
        "createdBy": { "displayName": "Maya", "imageUrl": "https://example.com/maya.png" },
        "reviewers": [{ "displayName": "Ada", "imageUrl": "https://example.com/ada.png" }],
        "_links": { "web": { "href": "https://dev.azure.com/acme/p/_git/r/pullrequest/12" } }
    }]});
    let items = parse_pr_list(&rows, "platform/web", "https://dev.azure.com/acme").unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].kind, "pr");
    assert_eq!(items[0].state, "open");
    assert!(items[0].draft);
    assert_eq!(items[0].assignees.len(), 2);
    assert!(items[0].attention_reason.is_empty());
}

#[test]
fn falls_back_to_repository_url_without_links() {
    let rows = json!({ "value": [{
        "pullRequestId": 12,
        "title": "Login",
        "status": "active",
        "creationDate": "2026-09-09T10:00:00Z",
        "repository": {
            "name": "web",
            "remoteUrl": "https://dev.azure.com/acme/platform/_git/web"
        }
    }]});
    let items = parse_pr_list(&rows, "platform/web", "https://dev.azure.com/acme").unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(
        items[0].url,
        "https://dev.azure.com/acme/platform/_git/web/pullrequest/12"
    );
}

#[test]
fn builds_pr_url_from_request_parts_without_row_links() {
    let rows = json!({ "value": [{
        "pullRequestId": 7,
        "title": "Login",
        "status": "active",
        "creationDate": "2026-09-09T10:00:00Z"
    }]});
    let items = parse_pr_list(&rows, "platform/web", "https://dev.azure.com/acme").unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(
        items[0].url,
        "https://dev.azure.com/acme/platform/_git/web/pullrequest/7"
    );
}

#[test]
fn maps_pull_request_states() {
    assert_eq!(normalize_pr_state("active"), "open");
    assert_eq!(normalize_pr_state("completed"), "merged");
    assert_eq!(normalize_pr_state("abandoned"), "closed");
}

#[test]
fn builds_work_item_queries() {
    let open = wit_wiql(Some("platform"), false, "open");
    assert!(open.contains("[System.TeamProject] = 'platform'"));
    assert!(open.contains("NOT IN"));
    assert!(!open.contains("@me"));
    let assigned = wit_wiql(None, true, "open");
    assert!(assigned.contains("[System.AssignedTo] = @me"));
    let all = wit_wiql(Some("platform"), false, "all");
    assert!(!all.contains("NOT IN"));
}

#[test]
fn parses_work_item_rows() {
    let row = json!({
        "id": 193,
        "fields": {
            "System.Title": "Global inbox",
            "System.State": "Active",
            "System.ChangedDate": "2026-09-12T17:28:00Z",
            "System.Tags": "feature; bug",
            "System.AssignedTo": { "displayName": "Maya" },
            "System.TeamProject": "platform"
        },
        "_links": { "html": { "href": "https://dev.azure.com/acme/_workitems/edit/193" } }
    });
    let item = parse_wit(&row).unwrap();
    assert_eq!(item.kind, "issue");
    assert_eq!(item.number, 193);
    assert_eq!(item.state, "open");
    assert_eq!(item.repo, "platform");
    assert_eq!(item.labels.len(), 2);
    assert_eq!(item.assignees[0].login, "Maya");
}

#[test]
fn parses_pull_request_threads() {
    let value = json!({ "value": [{
        "id": 3,
        "status": "fixed",
        "comments": [
            { "id": 1, "content": "", "author": { "displayName": "Ada" } },
            { "id": 2, "content": "Looks good", "publishedDate": "2026-09-09T10:00:00Z",
              "author": { "displayName": "Ada" }, "isDeleted": false }
        ]
    }]});
    let thread = parse_pr_thread(&value, "https://example.com/pr/9", false).unwrap();
    assert_eq!(thread.comments.len(), 1);
    assert_eq!(thread.comments[0].author, "Ada");
    assert!(thread.comments[0].resolved);
    assert_eq!(thread.comments[0].id, "3-2");
}

#[test]
fn pages_iteration_changes_until_azure_stops_reporting_more() {
    let rest = json!({ "changeEntries": [], "nextSkip": 100, "nextTop": 100 });
    assert_eq!(next_iteration_change_page(&rest, 0), Some(100));
    assert_eq!(next_iteration_change_page(&rest, 100), None);
    let done = json!({ "changeEntries": [] });
    assert_eq!(next_iteration_change_page(&done, 0), None);
}

#[test]
fn builds_iteration_change_list() {
    let value = json!({ "changeEntries": [
        { "item": { "path": "/src/new.ts", "isFolder": false }, "changeType": "add" },
        { "item": { "path": "/", "isFolder": true }, "changeType": "edit" }
    ]});
    let changes = parse_iteration_change_list(&value);
    assert_eq!(changes.len(), 1);
    assert_eq!(changes[0].path, "src/new.ts");
    assert_eq!(changes[0].change_type, "add");
}

#[test]
fn parses_git_diff_hunks_and_counts() {
    let output = "diff --git a/src/a.ts b/src/a.ts\n\
        new file mode 100644\n\
        index 0000000..3b18e51\n\
        --- /dev/null\n\
        +++ b/src/a.ts\n\
        @@ -0,0 +1,2 @@\n\
        +one\n\
        +two\n";
    let (additions, deletions, hunks, binary) = parse_git_diff_hunks(output);
    assert_eq!((additions, deletions), (2, 0));
    assert!(hunks.contains("@@ -0,0 +1,2 @@"));
    assert!(hunks.contains("+two"));
    assert!(!binary);

    let binary_output =
        "diff --git a/img.png b/img.png\nBinary files a/img.png and b/img.png differ\n";
    let (_, _, _, binary) = parse_git_diff_hunks(binary_output);
    assert!(binary);
}

#[test]
fn builds_unified_hunks_with_git() {
    // git is a hard runtime requirement (remote detection shells out to
    // it), so the test environment is expected to provide it.
    let Some((additions, deletions, hunks)) =
        git_unified_hunks(Some(b"one\ntwo\n"), Some(b"one\nTWO\nthree\n"))
    else {
        panic!("git diff should be available in the test environment");
    };
    assert_eq!((additions, deletions), (2, 1));
    assert!(hunks.contains("@@"));
    assert!(hunks.contains("+TWO"));
    assert!(
        git_unified_hunks(Some(b"same\n"), Some(b"same\n")).is_none(),
        "identical sides produce no hunks"
    );
}

#[test]
fn reads_latest_iteration_commits() {
    let value = json!({ "value": [
        { "id": 1,
          "sourceRefCommit": { "commitId": "aaa" },
          "targetRefCommit": { "commitId": "base1" } },
        { "id": 2,
          "sourceRefCommit": { "commitId": "bbb" },
          "commonRefCommit": { "commitId": "base2" },
          "targetRefCommit": { "commitId": "other" } }
    ]});
    assert_eq!(
        latest_iteration_commits(&value).unwrap(),
        (2, "bbb".to_string(), "base2".to_string())
    );
    assert!(
        latest_iteration_commits(&json!({ "value": [] })).is_err(),
        "an empty iteration list must not become a successful empty diff"
    );
    assert!(
        latest_iteration_commits(&json!({ "value": [{ "id": 3 }] })).is_err(),
        "an iteration without commits must fail instead of yielding an empty diff"
    );
    assert!(
        latest_iteration_commits(&json!({ "value": [{
            "id": 4,
            "commonRefCommit": { "commitId": "base" },
            "targetRefCommit": { "commitId": "target" }
        }] }))
        .is_err(),
        "a missing source commit must not yield an empty diff"
    );
    assert!(
        latest_iteration_commits(&json!({ "value": [{
            "id": 5,
            "sourceRefCommit": { "commitId": "source" }
        }] }))
        .is_err(),
        "a missing base commit must not yield an empty diff"
    );
}

#[test]
fn mr_diff_errors_when_iteration_commits_are_missing() {
    let (config, server) = serve_azure(vec![MockReply::json(
        200,
        json!({ "value": [{ "id": 1 }] }),
    )]);

    let error = azure_devops_mr_diff_for(&config, "platform/web", 9)
        .expect_err("an iteration without commits must not become an empty successful diff");
    assert!(
        error.to_string().contains("commits"),
        "the error should name the missing iteration commits: {error}"
    );

    let requests = server.join().unwrap();
    assert_eq!(requests.len(), 1, "no diff requests without a usable basis");
}

#[test]
fn mr_diff_propagates_truncated_iterations() {
    let (config, server) = serve_azure(vec![
        MockReply::json(200, pr_iterations("source", "base"))
            .with_header("x-ms-continuationtoken", "more-iterations"),
        MockReply::json(200, changed_files(&["/src/a.ts"])),
        MockReply::text(200, "alpha\n"),
    ]);

    let diff = azure_devops_mr_diff_for(&config, "platform/web", 9).unwrap();
    assert!(
        diff.truncated,
        "paged iterations must mark the diff truncated"
    );
    assert_eq!(diff.files.len(), 1);
    assert!(diff.patch.contains("+alpha"), "{}", diff.patch);
    server.join().unwrap();
}

#[test]
fn mr_diff_keeps_the_other_files_when_one_file_is_forbidden() {
    let (config, server) = serve_azure(vec![
        MockReply::json(200, pr_iterations("source", "base")),
        MockReply::json(200, changed_files(&["/src/a.ts", "/src/b.ts"])),
        MockReply::json(403, json!({ "message": "forbidden" })),
        MockReply::text(200, "beta\n"),
    ]);

    let diff = azure_devops_mr_diff_for(&config, "platform/web", 9).unwrap();
    assert!(diff.truncated, "a failed file must mark the diff truncated");
    assert_eq!(diff.files.len(), 2, "every changed path stays listed");
    assert_eq!(diff.files[0].path, "src/a.ts");
    assert_eq!(diff.files[0].additions, 0);
    assert_eq!(diff.files[1].path, "src/b.ts");
    assert_eq!(diff.files[1].additions, 1);
    assert!(
        diff.patch.contains("diff --git a/src/b.ts b/src/b.ts"),
        "the readable file keeps its hunks: {}",
        diff.patch
    );
    assert!(
        !diff.patch.contains("src/a.ts"),
        "the failed file stays out of the patch but listed in files: {}",
        diff.patch
    );
    server.join().unwrap();
}

#[test]
fn mr_diff_keeps_the_other_files_when_one_file_transport_fails() {
    let (config, server) = serve_azure(vec![
        MockReply::json(200, pr_iterations("source", "base")),
        MockReply::json(200, changed_files(&["/src/a.ts", "/src/b.ts"])),
        MockReply::hangup(),
        MockReply::text(200, "beta\n"),
    ]);

    let diff = azure_devops_mr_diff_for(&config, "platform/web", 9).unwrap();
    assert!(
        diff.truncated,
        "a timed-out file must mark the diff truncated"
    );
    assert_eq!(diff.files.len(), 2);
    assert_eq!(diff.files[1].path, "src/b.ts");
    assert_eq!(diff.files[1].additions, 1);
    assert!(diff.patch.contains("+beta"), "{}", diff.patch);
    server.join().unwrap();
}

#[test]
fn mr_diff_returns_hunks_for_a_complete_diff() {
    let (config, server) = serve_azure(vec![
        MockReply::json(200, pr_iterations("source", "base")),
        MockReply::json(200, changed_files(&["/src/a.ts", "/src/b.ts"])),
        MockReply::text(200, "alpha\n"),
        MockReply::text(200, "beta\n"),
    ]);

    let diff = azure_devops_mr_diff_for(&config, "platform/web", 9).unwrap();
    assert!(!diff.truncated);
    assert_eq!(diff.files.len(), 2);
    assert_eq!((diff.additions, diff.deletions), (2, 0));
    assert!(diff.patch.contains("@@"));
    assert!(diff.patch.contains("+alpha"));
    assert!(diff.patch.contains("+beta"));
    server.join().unwrap();
}

#[test]
fn sniffs_json_wrapped_and_binary_content() {
    let wrapped = serde_json::json!({ "content": "hello\n" });
    let raw = serde_json::to_vec(&wrapped).unwrap();
    match sniff_content(&raw) {
        FileContent::Text(bytes) => assert_eq!(bytes, b"hello\n"),
        _ => panic!("expected text content"),
    }
    assert!(matches!(sniff_content(b"a\0b"), FileContent::Binary));
    let truncated = serde_json::to_vec(&serde_json::json!({ "isTruncated": true })).unwrap();
    assert!(matches!(sniff_content(&truncated), FileContent::TooLarge));
}

#[test]
fn parses_boards_comments_with_comment_id() {
    // Real shape of GET {project}/_apis/wit/workitems/{id}/comments.
    let value = json!({
        "count": 2,
        "totalCount": 2,
        "comments": [
            {
                "commentId": 101,
                "text": "First comment",
                "createdDate": "2026-09-10T10:00:00Z",
                "createdBy": { "displayName": "Maya" },
                "url": "https://dev.azure.com/acme/_apis/wit/workItems/193/comments/101"
            },
            {
                "commentId": 102,
                "text": "",
                "createdDate": "2026-09-11T10:00:00Z",
                "createdBy": { "displayName": "Ada" },
                "url": "https://dev.azure.com/acme/_apis/wit/workItems/193/comments/102"
            }
        ]
    });
    let thread = parse_wit_thread(&value, false).unwrap();
    assert_eq!(thread.comments.len(), 1);
    assert_eq!(thread.comments[0].id, "101");
    assert_eq!(thread.comments[0].body, "First comment");
    assert_eq!(thread.comments[0].author, "Maya");
}

#[test]
fn prefers_closed_date_for_pull_requests() {
    let row = json!({
        "pullRequestId": 9,
        "title": "Ship",
        "status": "completed",
        "creationDate": "2026-09-01T10:00:00Z",
        "closedDate": "2026-09-12T10:00:00Z"
    });
    let item = parse_pr(&row, "platform/web", "https://dev.azure.com/acme").unwrap();
    assert_eq!(item.updated_at, "2026-09-12T10:00:00Z");
}

#[test]
fn extracts_wit_project_from_repo() {
    assert_eq!(wit_project("platform").unwrap(), "platform");
    assert_eq!(wit_project("platform/web").unwrap(), "platform");
    assert!(wit_project(" ").is_err());
}

#[test]
fn validates_explicit_project_repos() {
    assert_eq!(validate_repo(" platform/web ").unwrap(), "platform/web");
    assert!(validate_repo("platform").is_err());
    assert!(validate_repo("platform/web/extra").is_err());
}

#[test]
fn decodes_utf8_percent_sequences() {
    assert_eq!(percent_decode("caf%C3%A9"), "café");
    assert_eq!(percent_decode("my%20project"), "my project");
    // Malformed sequences pass through untouched.
    assert_eq!(percent_decode("100%"), "100%");
}

#[test]
fn escapes_project_quotes_in_wiql() {
    // A project name comes from the local git remote; a quote must not be
    // able to terminate the WIQL string literal.
    let query = wit_wiql(Some("o'brien"), false, "open");
    assert!(
        query.contains("[System.TeamProject] = 'o''brien'"),
        "{query}"
    );
}

#[test]
fn rejects_change_paths_with_control_characters() {
    let value = json!({ "changeEntries": [
        { "item": { "path": "/src/ok.ts", "isFolder": false }, "changeType": "add" },
        { "item": { "path": "/src/e\nvil.ts", "isFolder": false }, "changeType": "add" }
    ]});
    let changes = parse_iteration_change_list(&value);
    assert_eq!(changes.len(), 1);
    assert_eq!(changes[0].path, "src/ok.ts");
}

#[test]
fn counts_hunk_lines_that_look_like_file_headers() {
    let output = "diff --git a/a b/a\n\
        --- a/a\n\
        +++ b/a\n\
        @@ -1 +1,2 @@\n\
        -old\n\
        +++plus\n";
    let (additions, deletions, hunks, binary) = parse_git_diff_hunks(output);
    assert_eq!((additions, deletions), (1, 1));
    assert!(hunks.contains("+++plus"));
    assert!(!binary);
}

#[test]
fn builds_unified_hunks_for_a_one_sided_diff() {
    // Add/delete diffs must not depend on the Unix-only `/dev/null` path.
    assert!(
        git_unified_hunks(None, Some(b"new\n")).is_some(),
        "added file should produce hunks"
    );
    assert!(
        git_unified_hunks(Some(b"old\n"), None).is_some(),
        "deleted file should produce hunks"
    );
}

#[cfg(unix)]
#[test]
fn reads_remote_without_running_a_git_planted_in_the_repository() {
    use std::process::Command;

    let git = planted_git::real_git();
    let repo = planted_git::TempRepo::new("azure-r3-03");
    // The app process itself never runs from the project directory; give the
    // helper an empty cwd so `PATH=.` cannot resolve anything from there.
    let cwd = planted_git::TempRepo::new("azure-r3-03-cwd");
    planted_git::init_repo(
        repo.path(),
        &git,
        "https://dev.azure.com/acme/platform/_git/web.git",
    );
    planted_git::plant_fake_git(repo.path());

    // `PATH=.:/real/git/dir` is the trigger: the child starts in the project,
    // so an unpinned `Command::new("git")` runs the planted executable.
    let output = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "--ignored",
            "azure_devops::tests::planted_git_helper",
            "--nocapture",
        ])
        .current_dir(cwd.path())
        .env("PATH", planted_git::relative_path_to(&git))
        .env("KERNEL_R3_03_REPO", repo.path())
        .env("KERNEL_R3_03_URL", "https://dev.azure.com/acme")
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
    let repo = super::remote::azure_devops_repo_for(&root, &url)
        .expect("the real git should read the repository remote");
    assert_eq!(repo, "platform/web");
}

#[cfg(unix)]
#[test]
fn creates_tmp_dir_with_owner_only_permissions() {
    use std::os::unix::fs::PermissionsExt;

    let dir = create_secure_tmp_dir().expect("temp dir should be created");
    let mode = std::fs::metadata(&dir)
        .expect("temp dir metadata")
        .permissions()
        .mode()
        & 0o777;
    std::fs::remove_dir_all(&dir).expect("temp dir cleanup");
    assert_eq!(mode, 0o700);
}
