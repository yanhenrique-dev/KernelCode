use std::path::{Path, PathBuf};

use crate::fs::{git_checked, path_to_js};
use crate::session_store::SessionStore;

use super::create::{create, rename_branch};
use super::model::{contains_working_dir, git, list, parse_worktrees, same_path, session_ids};
use super::removal::{check_removal, remove};
use super::seeded::create_seeded;
use super::sessions::{prepare_removal, reconcile_removals, remove_with_sessions};

struct Repo(PathBuf);
impl Drop for Repo {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn repo() -> Repo {
    let dir =
        std::env::temp_dir().join(format!("kernelcode-worktree-test-{}", uuid::Uuid::new_v4()));
    let root = dir.join("repo");
    std::fs::create_dir_all(&root).unwrap();
    git_checked(&root, &["init", "-b", "main"]).unwrap();
    git_checked(
        &root,
        &[
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.com",
            "commit",
            "--allow-empty",
            "-m",
            "initial",
        ],
    )
    .unwrap();
    Repo(dir)
}

#[cfg(unix)]
fn fsmonitor_command(marker: &Path) -> String {
    format!("sh -c 'touch {}'", marker.display())
}

#[cfg(unix)]
#[test]
fn fsmonitor_from_repository_config_never_runs_in_listing_or_removal_preflight() {
    let repo = repo();
    let root = repo.0.join("repo");
    let tree = create(&root, "feature", "main", false).unwrap();
    let path = Path::new(&tree.path);

    // A downloaded repository can point core.fsmonitor at a program. Opening
    // its worktrees and the removal preflight must never execute it.
    let list_marker = repo.0.join("fsmonitor-list-ran");
    let check_marker = repo.0.join("fsmonitor-check-ran");

    git_checked(
        &root,
        &["config", "core.fsmonitor", &fsmonitor_command(&list_marker)],
    )
    .unwrap();
    let trees = list(&root).unwrap();
    // git_worktrees also asks each checkout for its dirty state.
    git(path, &["status", "--porcelain", "--untracked-files=normal"]).unwrap();
    let list_ran = list_marker.exists();

    git_checked(
        &root,
        &[
            "config",
            "core.fsmonitor",
            &fsmonitor_command(&check_marker),
        ],
    )
    .unwrap();
    check_removal(&root, path, false, false).unwrap();
    let check_ran = check_marker.exists();

    assert_eq!(trees.len(), 2);
    assert!(
        !list_ran && !check_ran,
        "core.fsmonitor ran (listing: {list_ran}, removal preflight: {check_ran})"
    );
}

#[test]
fn parses_literal_paths_and_worktree_flags() {
    let trees = parse_worktrees("worktree /repo\0HEAD abc\0branch refs/heads/main\0\0worktree /a\nquoted\"path\0HEAD def\0detached\0locked reason\0prunable missing\0\0");
    assert!(trees[0].is_main);
    assert_eq!(trees[1].path, "/a\nquoted\"path");
    assert!(trees[1].locked && trees[1].prunable);
    assert!(!trees[1].is_main);
}

#[test]
fn isolates_changes_and_preserves_branch_on_removal() {
    let repo = repo();
    let root = repo.0.join("repo");
    std::fs::write(root.join("main-only"), "main change").unwrap();
    git_checked(&root, &["add", "main-only"]).unwrap();
    let tree = create(&root, "feature/test", "main", false).unwrap();
    let path = Path::new(&tree.path);
    assert!(!path.join("main-only").exists());
    assert!(git(path, &["diff", "--cached", "--name-only"])
        .unwrap()
        .is_empty());
    std::fs::write(path.join("feature-only"), "feature change").unwrap();
    git_checked(path, &["add", "feature-only"]).unwrap();
    git_checked(
        path,
        &[
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.com",
            "commit",
            "-m",
            "feature commit",
        ],
    )
    .unwrap();
    let commit = git(path, &["rev-parse", "HEAD"]).unwrap();
    assert_ne!(commit, git(&root, &["rev-parse", "HEAD"]).unwrap());
    assert_eq!(
        git(&root, &["diff", "--cached", "--name-only"])
            .unwrap()
            .trim(),
        "main-only"
    );
    assert!(!root.join("feature-only").exists());
    std::fs::write(path.join("uncommitted"), "keep unless forced").unwrap();
    assert!(remove(&root, path, false).is_err());
    assert!(path.join("uncommitted").exists());
    assert!(remove(&root, &root, true).is_err());
    remove(&root, path, true).unwrap();
    assert!(root.join("main-only").exists());
    assert_eq!(
        git(&root, &["rev-parse", "--verify", "refs/heads/feature/test"]).unwrap(),
        commit
    );
}

#[test]
fn orchestration_worktree_starts_from_the_lead_checkout_contents() {
    let repo = repo();
    let root = repo.0.join("repo");
    std::fs::write(root.join("tracked.txt"), "head\n").unwrap();
    std::fs::write(root.join("deleted.txt"), "delete me\n").unwrap();
    git_checked(&root, &["add", "."]).unwrap();
    git_checked(
        &root,
        &[
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@example.com",
            "commit",
            "-m",
            "files",
        ],
    )
    .unwrap();
    std::fs::write(root.join("tracked.txt"), "lead dirty\n").unwrap();
    std::fs::write(root.join("untracked.txt"), "lead new\n").unwrap();
    std::fs::remove_file(root.join("deleted.txt")).unwrap();

    let tree = create_seeded(&root, "mc/orch-testworker").unwrap();
    let worker = Path::new(&tree.path);
    assert_eq!(
        std::fs::read_to_string(worker.join("tracked.txt")).unwrap(),
        "lead dirty\n"
    );
    assert_eq!(
        std::fs::read_to_string(worker.join("untracked.txt")).unwrap(),
        "lead new\n"
    );
    assert!(!worker.join("deleted.txt").exists());
    assert_eq!(
        create_seeded(&root, "mc/orch-testworker").unwrap().path,
        tree.path
    );

    std::fs::write(root.join("tracked.txt"), "later lead edit\n").unwrap();
    assert!(create_seeded(&root, "mc/orch-testworker").is_err());
    assert_eq!(
        std::fs::read_to_string(worker.join("tracked.txt")).unwrap(),
        "lead dirty\n"
    );
    remove(&root, worker, true).unwrap();
}

#[test]
fn reuses_branches_and_rejects_locked_or_unregistered_paths() {
    let repo = repo();
    let root = repo.0.join("repo");
    git_checked(&root, &["branch", "existing"]).unwrap();
    let tree = create(&root, "existing", "HEAD", true).unwrap();
    assert!(create(&root, "existing", "HEAD", true).is_err());
    assert!(create(&root, "main", "HEAD", true).is_err());
    assert!(create(&root, "bad name", "HEAD", false).is_err());
    assert!(create(&root, "valid", "--help", false).is_err());
    git_checked(&root, &["worktree", "lock", &tree.path]).unwrap();
    assert!(remove(&root, Path::new(&tree.path), true).is_err());
    assert!(remove(&root, &repo.0, true).is_err());
}

#[test]
fn renames_only_temporary_worktree_branches() {
    let repo = repo();
    let root = repo.0.join("repo");
    let tree = create(&root, "mc/12345678", "main", false).unwrap();
    let renamed = rename_branch(&root, Path::new(&tree.path), "mc/faster-worktrees").unwrap();
    assert_eq!(renamed.branch.as_deref(), Some("mc/faster-worktrees"));
    assert!(git(
        &root,
        &["rev-parse", "--verify", "refs/heads/mc/faster-worktrees"]
    )
    .is_ok());
    assert!(rename_branch(&root, &root, "mc/nope").is_err());

    let regular = create(&root, "feature/manual", "main", false).unwrap();
    assert!(rename_branch(&root, Path::new(&regular.path), "mc/should-not-change").is_err());
}

#[test]
fn removal_preflight_is_read_only_and_rejects_blockers() {
    let repo = repo();
    let root = repo.0.join("repo");
    let tree = create(&root, "feature", "main", false).unwrap();
    let path = Path::new(&tree.path);
    std::fs::write(path.join("keep-me"), "local changes").unwrap();
    assert!(check_removal(&root, path, true, true)
        .unwrap_err()
        .to_string()
        .contains("terminals"));
    assert!(check_removal(&root, path, false, false).is_err());
    check_removal(&root, path, true, false).unwrap();
    assert!(path.join("keep-me").exists());
    assert_eq!(list(&root).unwrap().len(), 2);
    assert!(check_removal(&root, &root, true, false).is_err());
    assert!(check_removal(&root, &repo.0, true, false).is_err());
    git_checked(&root, &["worktree", "lock", &tree.path]).unwrap();
    assert!(check_removal(&root, path, true, false)
        .unwrap_err()
        .to_string()
        .contains("locked"));
    assert!(path.join("keep-me").exists());
}

#[test]
fn references_include_archived_sessions_and_directly_opened_worktrees() {
    let repo = repo();
    let root = repo.0.join("repo");
    let tree = create(&root, "feature", "main", false).unwrap();
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    for (id, cwd, worktree, archived) in [
        ("shared", path_to_js(&root), Some(tree.path.clone()), 0),
        ("archived", path_to_js(&root), Some(tree.path.clone()), 1),
        ("direct", tree.path.clone(), None, 0),
        ("main", path_to_js(&root), None, 0),
    ] {
        conn.execute(
            "INSERT INTO sessions (id, cwd, harness, model, runtime_mode, title, blocks_json, created_at, updated_at, worktree_cwd, archived) VALUES (?1, ?2, 'opencode', 'test', 'full-access', 'Test', '[]', 0, 0, ?3, ?4)",
            rusqlite::params![id, cwd, worktree, archived],
        ).unwrap();
    }
    let mut ids = session_ids(&conn, Path::new(&tree.path)).unwrap();
    ids.sort();
    assert_eq!(ids, vec!["archived", "direct", "shared"]);
    assert!(!contains_working_dir(
        &root,
        &PathBuf::from(format!("{}-other", root.display()))
    ));
}

#[test]
fn removal_preserves_shared_archived_and_direct_sessions() {
    let repo = repo();
    let root = repo.0.join("repo").canonicalize().unwrap();
    let tree = create(&root, "feature", "main", false).unwrap();
    let path = Path::new(&tree.path);
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let blocks = r#"[{"id":"u","role":"user","text":"Keep my conversation"}]"#;
    for (id, cwd, worktree, archived) in [
        ("shared", path_to_js(&root), Some(tree.path.clone()), 0),
        ("archived", path_to_js(&root), Some(tree.path.clone()), 1),
        ("direct", tree.path.clone(), None, 0),
        ("main", path_to_js(&root), None, 0),
    ] {
        conn.execute(
            "INSERT INTO sessions (id, cwd, harness, model, runtime_mode, title, blocks_json, created_at, updated_at, worktree_cwd, archived, branch, provider_session_id) VALUES (?1, ?2, 'opencode', 'test', 'full-access', 'Keep title', ?3, 10, 20, ?4, ?5, 'feature', 'provider')",
            rusqlite::params![id, cwd, blocks, worktree, archived],
        ).unwrap();
    }
    assert!(remove_with_sessions(&conn, &root, path, true, false).is_err());
    // An actual Git removal failure must roll back the database changes.
    std::fs::write(path.join("dirty"), "uncommitted").unwrap();
    assert!(remove_with_sessions(&conn, &root, path, false, true).is_err());
    assert_eq!(session_ids(&conn, path).unwrap().len(), 3);
    let mut removed = remove_with_sessions(&conn, path, path, true, true).unwrap();
    removed.session_ids.sort();
    assert_eq!(removed.session_ids, vec!["archived", "direct", "shared"]);
    // Git omits the verbatim prefix added by canonicalize() on Windows.
    assert!(same_path(Path::new(&removed.project_cwd), &root));
    assert!(!path.exists());
    assert!(session_ids(&conn, path).unwrap().is_empty());
    for id in &removed.session_ids {
        let row: (String, String, String, i64, i64, i64, Option<String>, Option<String>, String) = conn.query_row(
            "SELECT cwd, title, blocks_json, created_at, updated_at, worktree_removed, branch, provider_session_id, worktree_cwd FROM sessions WHERE id = ?1", [id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?, row.get(7)?, row.get(8)?)),
        ).unwrap();
        let expected_cwd = if id == "direct" {
            removed.project_cwd.clone()
        } else {
            path_to_js(&root)
        };
        assert_eq!(
            row,
            (
                expected_cwd,
                "Keep title".into(),
                blocks.into(),
                10,
                20,
                1,
                None,
                None,
                tree.path.clone()
            )
        );
    }
    let archived: bool = conn
        .query_row(
            "SELECT archived FROM sessions WHERE id = 'archived'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert!(archived);
    let main_removed: bool = conn
        .query_row(
            "SELECT worktree_removed FROM sessions WHERE id = 'main'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert!(!main_removed);
    assert!(git(&root, &["rev-parse", "--verify", "refs/heads/feature"]).is_ok());
}

#[test]
fn startup_recovers_interruptions_before_and_after_git_removal() {
    type StoredContext = (
        String,
        Option<String>,
        bool,
        Option<String>,
        Option<String>,
        Option<i64>,
        Option<i64>,
    );
    for git_removed in [false, true] {
        let repo = repo();
        let root = repo.0.join("repo");
        let tree = create(&root, "feature", "main", false).unwrap();
        let main = list(&root).unwrap().remove(0).path;
        let db = repo.0.join("sessions.db");
        {
            let store = SessionStore::open(db.clone()).unwrap();
            let conn = store.lock_conn().unwrap();
            conn.execute(
                "INSERT INTO sessions (id, cwd, harness, model, runtime_mode, title, created_at, updated_at, branch, provider_session_id, context_used, context_window)
                 VALUES ('s1', ?1, 'opencode', 'test', 'full-access', 'Keep title', 10, 20, 'feature', 'provider', 12, 100)",
                [&tree.path],
            ).unwrap();
            conn.execute(
                "INSERT INTO in_flight_sessions (session_id, cwd, sort_index) VALUES ('s1', ?1, 3)",
                [&tree.path],
            )
            .unwrap();
            prepare_removal(&conn, Path::new(&tree.path), &main, &["s1".into()]).unwrap();
            if git_removed {
                remove(&root, Path::new(&tree.path), true).unwrap();
            }
            // Drop the connection without finalizing, as on process exit.
        }
        let store = SessionStore::open(db).unwrap();
        let conn = store.lock_conn().unwrap();
        let state: StoredContext = conn.query_row(
            "SELECT cwd, worktree_cwd, worktree_removed, branch, provider_session_id, context_used, context_window FROM sessions WHERE id = 's1'", [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?, row.get(6)?)),
        ).unwrap();
        if git_removed {
            assert_eq!(state, (main, Some(tree.path), true, None, None, None, None));
        } else {
            assert_eq!(
                state,
                (
                    tree.path.clone(),
                    None,
                    false,
                    Some("feature".into()),
                    Some("provider".into()),
                    Some(12),
                    Some(100)
                )
            );
            let in_flight: (String, i64) = conn
                .query_row(
                    "SELECT cwd, sort_index FROM in_flight_sessions WHERE session_id = 's1'",
                    [],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .unwrap();
            assert_eq!(in_flight, (tree.path, 3));
        }
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM worktree_removals", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 0);
    }
}

#[test]
fn database_failures_keep_worktree_and_session_state_consistent() {
    let repo = repo();
    let root = repo.0.join("repo");
    let tree = create(&root, "feature", "main", false).unwrap();
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    conn.execute(
        "INSERT INTO sessions (id, cwd, harness, model, runtime_mode, title, created_at, updated_at)
         VALUES ('s1', ?1, 'opencode', 'test', 'full-access', 'Keep title', 10, 20)",
        [&tree.path],
    ).unwrap();
    conn.execute_batch(
        "CREATE TRIGGER fail_prepare BEFORE INSERT ON worktree_removals
         BEGIN SELECT RAISE(ABORT, 'journal unavailable'); END;",
    )
    .unwrap();
    assert!(remove_with_sessions(&conn, &root, Path::new(&tree.path), true, true).is_err());
    assert!(Path::new(&tree.path).exists());
    assert_eq!(session_ids(&conn, Path::new(&tree.path)).unwrap(), ["s1"]);
    conn.execute_batch("DROP TRIGGER fail_prepare").unwrap();
    conn.execute_batch(
        "CREATE TRIGGER fail_cleanup BEFORE DELETE ON worktree_removals
         BEGIN SELECT RAISE(ABORT, 'cleanup unavailable'); END;",
    )
    .unwrap();
    let removed = remove_with_sessions(&conn, &root, Path::new(&tree.path), true, true).unwrap();
    assert_eq!(removed.session_ids, ["s1"]);
    assert!(!Path::new(&tree.path).exists());
    let detached: bool = conn
        .query_row(
            "SELECT worktree_removed FROM sessions WHERE id = 's1'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert!(detached);
    let pending: i64 = conn
        .query_row("SELECT COUNT(*) FROM worktree_removals", [], |row| {
            row.get(0)
        })
        .unwrap();
    assert_eq!(pending, 1);
    conn.execute_batch("DROP TRIGGER fail_cleanup").unwrap();
    reconcile_removals(&conn).unwrap();
    let detached: bool = conn
        .query_row(
            "SELECT worktree_removed FROM sessions WHERE id = 's1'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert!(detached);
}
