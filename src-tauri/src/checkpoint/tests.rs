use super::*;
use std::io::ErrorKind;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static TMP_SEQ: AtomicU64 = AtomicU64::new(0);

struct Tmp(PathBuf);
impl Drop for Tmp {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn tmp(label: &str) -> Tmp {
    loop {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-checkpoint-{label}-{}-{stamp}-{seq}",
            std::process::id()
        ));
        match std::fs::create_dir(&dir) {
            Ok(()) => return Tmp(dir),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => panic!("{}", error),
        }
    }
}

fn git(dir: &Path, args: &[&str]) -> bool {
    Command::new("git")
        .args(args)
        .current_dir(dir)
        .env("GIT_AUTHOR_NAME", "kernelcode")
        .env("GIT_AUTHOR_EMAIL", "kernelcode@test")
        .env("GIT_COMMITTER_NAME", "kernelcode")
        .env("GIT_COMMITTER_EMAIL", "kernelcode@test")
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

fn init_git_commit(dir: &Path, files: &[(&str, &str)]) -> bool {
    if !git(dir, &["init", "-b", "main"]) && !git(dir, &["init"]) {
        return false;
    }
    let _ = git(dir, &["config", "user.email", "kernelcode@test"]);
    let _ = git(dir, &["config", "user.name", "kernelcode"]);
    let _ = git(dir, &["config", "core.autocrlf", "false"]);
    for (name, contents) in files {
        let path = dir.join(name);
        if let Some(parent) = path.parent() {
            if std::fs::create_dir_all(parent).is_err() {
                return false;
            }
        }
        if std::fs::write(&path, contents).is_err() {
            return false;
        }
    }
    git(dir, &["add", "."]) && git(dir, &["commit", "-m", "init"])
}

fn store() -> (Tmp, CheckpointStore) {
    let dir = tmp("store");
    let store = CheckpointStore::new(dir.0.clone());
    (dir, store)
}

fn relatives(status: &CheckpointStatus) -> Vec<&str> {
    status
        .files
        .iter()
        .map(|file| file.relative.as_str())
        .collect()
}

fn record(store: &CheckpointStore, id: &str, cwd: &str, paths: &[&str]) {
    let owned: Vec<String> = paths.iter().map(|path| (*path).to_string()).collect();
    store.capture(id, cwd, &owned).unwrap();
    // Most legacy tests write before calling this helper. Mark their
    // already-captured baselines as if a tool-start prepare event ran;
    // dedicated tests below exercise the real prepare/capture lifecycle.
    let root = project_root(cwd).unwrap();
    let dir = store.session_dir(id);
    let mut manifest = read_manifest(&dir).unwrap().unwrap();
    for path in paths {
        manifest
            .prepared
            .insert(relative_to_root(&root, path).unwrap());
    }
    write_manifest(&dir, &manifest).unwrap();
}

#[test]
fn forgetting_a_session_removes_its_snapshot_directory() {
    let root = tmp("forget-session");
    let store = CheckpointStore::new(root.0.join("checkpoints"));
    let dir = store.session_dir("session-1");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("manifest.json"), "{}").unwrap();
    assert!(dir.exists());

    store.forget_session("session-1").unwrap();

    assert!(!dir.exists());
}

#[test]
fn undo_reverts_only_session_files_and_keeps_user_dirty() {
    let repo = tmp("keep-user");
    if !init_git_commit(&repo.0, &[("user.txt", "mine\n"), ("clean.txt", "head\n")]) {
        return;
    }
    std::fs::write(repo.0.join("user.txt"), "mine-dirty\n").unwrap();
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();

    store.ensure("s1", &cwd).unwrap();

    std::fs::write(repo.0.join("user.txt"), "agent-on-user\n").unwrap();
    std::fs::write(repo.0.join("clean.txt"), "agent-on-clean\n").unwrap();
    std::fs::write(repo.0.join("new.txt"), "created\n").unwrap();
    record(&store, "s1", &cwd, &["user.txt", "clean.txt", "new.txt"]);

    let status = store.status("s1", &cwd).unwrap();
    assert_eq!(relatives(&status), vec!["clean.txt", "new.txt", "user.txt"]);

    store.undo("s1", &cwd, None).unwrap();

    assert_eq!(
        std::fs::read_to_string(repo.0.join("user.txt")).unwrap(),
        "mine-dirty\n"
    );
    assert_eq!(
        std::fs::read_to_string(repo.0.join("clean.txt")).unwrap(),
        "head\n"
    );
    assert!(!repo.0.join("new.txt").exists());
    assert!(store.status("s1", &cwd).unwrap().files.is_empty());
}

#[test]
fn undo_does_not_touch_untouched_user_files() {
    let repo = tmp("untouched");
    if !init_git_commit(&repo.0, &[("keep.txt", "head\n"), ("edit.txt", "head\n")]) {
        return;
    }
    std::fs::write(repo.0.join("keep.txt"), "user\n").unwrap();
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();

    std::fs::write(repo.0.join("edit.txt"), "agent\n").unwrap();
    std::fs::write(repo.0.join("created.txt"), "new\n").unwrap();
    record(&store, "s1", &cwd, &["edit.txt", "created.txt"]);

    let status = store.status("s1", &cwd).unwrap();
    assert_eq!(relatives(&status), vec!["created.txt", "edit.txt"]);

    store.undo("s1", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("keep.txt")).unwrap(),
        "user\n"
    );
    assert_eq!(
        std::fs::read_to_string(repo.0.join("edit.txt")).unwrap(),
        "head\n"
    );
    assert!(!repo.0.join("created.txt").exists());
}

#[test]
fn ensure_is_idempotent_across_turns() {
    let repo = tmp("idempotent");
    if !init_git_commit(&repo.0, &[("a.txt", "head\n")]) {
        return;
    }
    std::fs::write(repo.0.join("a.txt"), "user\n").unwrap();
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    std::fs::write(repo.0.join("a.txt"), "agent-1\n").unwrap();
    record(&store, "s1", &cwd, &["a.txt"]);
    store.ensure("s1", &cwd).unwrap();
    std::fs::write(repo.0.join("b.txt"), "agent-2\n").unwrap();
    record(&store, "s1", &cwd, &["b.txt"]);

    store.undo("s1", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("a.txt")).unwrap(),
        "user\n"
    );
    assert!(!repo.0.join("b.txt").exists());
}

#[test]
fn keep_clears_review_and_leaves_files() {
    let repo = tmp("keep");
    if !init_git_commit(&repo.0, &[("a.txt", "head\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    std::fs::write(repo.0.join("a.txt"), "agent\n").unwrap();
    std::fs::write(repo.0.join("b.txt"), "new\n").unwrap();
    record(&store, "s1", &cwd, &["a.txt", "b.txt"]);
    assert!(!store.status("s1", &cwd).unwrap().files.is_empty());

    store.keep("s1", &cwd, None).unwrap();
    assert!(store.status("s1", &cwd).unwrap().files.is_empty());
    assert_eq!(
        std::fs::read_to_string(repo.0.join("a.txt")).unwrap(),
        "agent\n"
    );
    assert_eq!(
        std::fs::read_to_string(repo.0.join("b.txt")).unwrap(),
        "new\n"
    );
}

#[test]
fn keep_one_file_then_undo_the_rest() {
    let repo = tmp("keep-one");
    if !init_git_commit(&repo.0, &[("a.txt", "head-a\n"), ("b.txt", "head-b\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    std::fs::write(repo.0.join("a.txt"), "agent-a\n").unwrap();
    std::fs::write(repo.0.join("b.txt"), "agent-b\n").unwrap();
    record(&store, "s1", &cwd, &["a.txt", "b.txt"]);

    store.keep("s1", &cwd, Some("a.txt")).unwrap();
    let status = store.status("s1", &cwd).unwrap();
    assert_eq!(relatives(&status), vec!["b.txt"]);

    store.undo("s1", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("a.txt")).unwrap(),
        "agent-a\n"
    );
    assert_eq!(
        std::fs::read_to_string(repo.0.join("b.txt")).unwrap(),
        "head-b\n"
    );
}

#[test]
fn ensure_baselines_other_session_dirty_files() {
    let repo = tmp("ensure-baseline");
    if !init_git_commit(&repo.0, &[("plan.md", "old\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();

    store.ensure("s1", &cwd).unwrap();
    std::fs::write(repo.0.join("plan.md"), "session-one\n").unwrap();
    record(&store, "s1", &cwd, &["plan.md"]);

    store.ensure("s2", &cwd).unwrap();
    assert!(store.status("s2", &cwd).unwrap().files.is_empty());
}

#[test]
fn other_session_edits_do_not_appear_in_review() {
    let repo = tmp("two-sessions");
    if !init_git_commit(&repo.0, &[("plan.md", "old\n"), ("readme.md", "old\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();

    store.ensure("s1", &cwd).unwrap();
    std::fs::write(repo.0.join("plan.md"), "session-one\n").unwrap();
    record(&store, "s1", &cwd, &["plan.md"]);
    assert_eq!(
        relatives(&store.status("s1", &cwd).unwrap()),
        vec!["plan.md"]
    );

    store.ensure("s2", &cwd).unwrap();
    std::fs::write(repo.0.join("readme.md"), "session-two\n").unwrap();
    record(&store, "s2", &cwd, &["readme.md"]);

    assert_eq!(
        relatives(&store.status("s1", &cwd).unwrap()),
        vec!["plan.md"]
    );
    assert_eq!(
        relatives(&store.status("s2", &cwd).unwrap()),
        vec!["readme.md"]
    );

    store.undo("s1", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("plan.md")).unwrap(),
        "old\n"
    );
    assert_eq!(
        std::fs::read_to_string(repo.0.join("readme.md")).unwrap(),
        "session-two\n"
    );
}

#[test]
fn read_only_session_has_no_changes_when_another_session_edits() {
    let repo = tmp("read-only-session");
    if !init_git_commit(&repo.0, &[("app.ts", "head\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("writer", &cwd).unwrap();
    store.ensure("reader", &cwd).unwrap();

    store.prepare("writer", &cwd, &["app.ts".into()]).unwrap();
    std::fs::write(repo.0.join("app.ts"), "writer\n").unwrap();
    store.capture("writer", &cwd, &["app.ts".into()]).unwrap();

    assert_eq!(
        relatives(&store.status("writer", &cwd).unwrap()),
        vec!["app.ts"]
    );
    assert!(store.status("reader", &cwd).unwrap().files.is_empty());
}

#[test]
fn status_counts_only_the_session_delta_from_its_pre_edit_snapshot() {
    let repo = tmp("session-counts");
    if !init_git_commit(&repo.0, &[("app.ts", "head\n")]) {
        return;
    }
    std::fs::write(repo.0.join("app.ts"), "user-one\nuser-two\n").unwrap();
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    store.prepare("s1", &cwd, &["app.ts".into()]).unwrap();
    std::fs::write(repo.0.join("app.ts"), "user-one\nuser-two\nagent\n").unwrap();
    store.capture("s1", &cwd, &["app.ts".into()]).unwrap();

    let status = store.status("s1", &cwd).unwrap();
    assert_eq!(status.files.len(), 1);
    assert_eq!(status.files[0].additions, 1);
    assert_eq!(status.files[0].deletions, 0);
    assert!(status.files[0].exact);
    assert!(status.files[0].undoable);
    assert_eq!(status.files[0].path, path_to_js(&repo.0.join("app.ts")));

    let diff = store.file_diff("s1", &cwd, "app.ts").unwrap();
    assert_eq!(diff.original, "user-one\nuser-two\n");
    assert_eq!(diff.current, "user-one\nuser-two\nagent\n");
    assert_eq!(diff.path, path_to_js(&repo.0.join("app.ts")));

    // Review remains the captured session result, not a later shared
    // working-tree state.
    std::fs::write(repo.0.join("app.ts"), "user-one\nuser-two\nagent\nother\n").unwrap();
    let diff = store.file_diff("s1", &cwd, "app.ts").unwrap();
    assert_eq!(diff.current, "user-one\nuser-two\nagent\n");
}

#[test]
fn shared_file_keeps_session_scoped_review_but_disables_unsafe_undo() {
    let repo = tmp("shared-file");
    if !init_git_commit(&repo.0, &[("app.ts", "head\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    store.ensure("s2", &cwd).unwrap();

    store.prepare("s1", &cwd, &["app.ts".into()]).unwrap();
    std::fs::write(repo.0.join("app.ts"), "session-one\n").unwrap();
    store.capture("s1", &cwd, &["app.ts".into()]).unwrap();

    store.prepare("s2", &cwd, &["app.ts".into()]).unwrap();
    std::fs::write(repo.0.join("app.ts"), "session-one\nsession-two\n").unwrap();
    store.capture("s2", &cwd, &["app.ts".into()]).unwrap();

    let s1 = store.status("s1", &cwd).unwrap();
    let s2 = store.status("s2", &cwd).unwrap();
    assert!(s1.files[0].exact);
    assert!(s2.files[0].exact);
    assert_eq!((s1.files[0].additions, s1.files[0].deletions), (1, 1));
    assert_eq!((s2.files[0].additions, s2.files[0].deletions), (1, 0));
    assert!(!s1.files[0].undoable);
    assert!(!s2.files[0].undoable);
    let s1_diff = store.file_diff("s1", &cwd, "app.ts").unwrap();
    assert_eq!(s1_diff.original, "head\n");
    assert_eq!(s1_diff.current, "session-one\n");
    let s2_diff = store.file_diff("s2", &cwd, "app.ts").unwrap();
    assert_eq!(s2_diff.original, "session-one\n");
    assert_eq!(s2_diff.current, "session-one\nsession-two\n");
    assert!(store.undo("s1", &cwd, None).is_err());
    assert_eq!(
        std::fs::read_to_string(repo.0.join("app.ts")).unwrap(),
        "session-one\nsession-two\n"
    );

    // Accepting s1 releases its ownership without touching the file. The
    // second session can then safely undo back to the contents it started
    // from, preserving s1's accepted line.
    store.keep("s1", &cwd, None).unwrap();
    assert!(store.status("s2", &cwd).unwrap().files[0].undoable);
    store.undo("s2", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("app.ts")).unwrap(),
        "session-one\n"
    );
}

#[test]
fn undo_refuses_a_file_changed_after_the_session_edit() {
    let repo = tmp("changed-after");
    if !init_git_commit(&repo.0, &[("app.ts", "head\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    store.prepare("s1", &cwd, &["app.ts".into()]).unwrap();
    std::fs::write(repo.0.join("app.ts"), "agent\n").unwrap();
    store.capture("s1", &cwd, &["app.ts".into()]).unwrap();

    std::fs::write(repo.0.join("app.ts"), "agent\nother\n").unwrap();

    assert!(!store.status("s1", &cwd).unwrap().files[0].undoable);
    assert!(store.undo("s1", &cwd, None).is_err());
    assert_eq!(
        std::fs::read_to_string(repo.0.join("app.ts")).unwrap(),
        "agent\nother\n"
    );
}

#[test]
fn capture_missing_path_lets_non_git_undo_delete() {
    let project = tmp("nongit");
    let cwd = project.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    store
        .prepare(
            "s1",
            &cwd,
            &[project.0.join("made.txt").to_string_lossy().into_owned()],
        )
        .unwrap();
    std::fs::write(project.0.join("made.txt"), "hello\n").unwrap();
    store
        .capture(
            "s1",
            &cwd,
            &[project.0.join("made.txt").to_string_lossy().into_owned()],
        )
        .unwrap();
    assert_eq!(
        relatives(&store.status("s1", &cwd).unwrap()),
        vec!["made.txt"]
    );
    store.undo("s1", &cwd, None).unwrap();
    assert!(!project.0.join("made.txt").exists());
}

#[test]
fn mono_changes_in_two_repositories_can_be_kept_independently() {
    let home = tmp("mono-multiple-repos");
    for name in ["a", "b"] {
        let repo = home.0.join(name);
        std::fs::create_dir(&repo).unwrap();
        assert!(init_git_commit(&repo, &[("file.txt", "old\n")]));
    }
    let cwd = home.0.to_string_lossy().into_owned();
    let paths: Vec<String> = ["a/file.txt", "b/file.txt"]
        .into_iter()
        .map(|path| home.0.join(path).to_string_lossy().into_owned())
        .collect();
    let (_root, store) = store();
    store.begin_turn("mono", &cwd, "turn").unwrap();
    store.prepare("mono", &cwd, &paths).unwrap();
    for path in &paths {
        std::fs::write(path, "mono change\n").unwrap();
    }
    store.capture("mono", &cwd, &paths).unwrap();
    store.finish_turn("mono", &cwd, "turn").unwrap();
    assert_eq!(
        relatives(&store.status("mono", &cwd).unwrap()),
        vec!["a/file.txt", "b/file.txt"]
    );
    store.keep("mono", &cwd, Some("a/file.txt")).unwrap();
    assert_eq!(
        relatives(&store.status("mono", &cwd).unwrap()),
        vec!["b/file.txt"]
    );
    assert_eq!(std::fs::read_to_string(&paths[1]).unwrap(), "mono change\n");
}

#[test]
fn late_capture_is_not_attributed_to_the_session() {
    let repo = tmp("late-capture");
    if !init_git_commit(&repo.0, &[("a.txt", "head\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();
    std::fs::write(repo.0.join("a.txt"), "agent\n").unwrap();
    store.capture("s1", &cwd, &["a.txt".into()]).unwrap();
    assert!(store.status("s1", &cwd).unwrap().files.is_empty());
    store.undo("s1", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("a.txt")).unwrap(),
        "agent\n"
    );

    // A later structured edit in that same session replaces the
    // untrusted completion-only claim with a real boundary.
    store.ensure("s1", &cwd).unwrap();
    store.capture("s1", &cwd, &["a.txt".into()]).unwrap();
    store.prepare("s1", &cwd, &["a.txt".into()]).unwrap();
    std::fs::write(repo.0.join("a.txt"), "same-session-valid\n").unwrap();
    store.capture("s1", &cwd, &["a.txt".into()]).unwrap();
    assert!(store.status("s1", &cwd).unwrap().files[0].undoable);
    store.undo("s1", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("a.txt")).unwrap(),
        "agent\n"
    );

    // An old/unprepared claim is not ownership and must not block a later
    // session that recorded a trustworthy before/after pair.
    store.ensure("s2", &cwd).unwrap();
    store.prepare("s2", &cwd, &["a.txt".into()]).unwrap();
    std::fs::write(repo.0.join("a.txt"), "second-session\n").unwrap();
    store.capture("s2", &cwd, &["a.txt".into()]).unwrap();
    assert!(store.status("s2", &cwd).unwrap().files[0].undoable);
    store.undo("s2", &cwd, None).unwrap();
    assert_eq!(
        std::fs::read_to_string(repo.0.join("a.txt")).unwrap(),
        "agent\n"
    );
}

#[test]
fn committed_session_changes_leave_review() {
    let repo = tmp("committed");
    if !init_git_commit(&repo.0, &[("edit.txt", "head\n"), ("delete.txt", "head\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();

    std::fs::write(repo.0.join("edit.txt"), "agent\n").unwrap();
    std::fs::write(repo.0.join("created.txt"), "new\n").unwrap();
    std::fs::remove_file(repo.0.join("delete.txt")).unwrap();
    record(
        &store,
        "s1",
        &cwd,
        &["edit.txt", "created.txt", "delete.txt"],
    );
    assert_eq!(
        relatives(&store.status("s1", &cwd).unwrap()),
        vec!["created.txt", "delete.txt", "edit.txt"]
    );

    assert!(git(&repo.0, &["add", "-A"]));
    assert!(git(&repo.0, &["commit", "-m", "agent changes"]));
    assert!(store.status("s1", &cwd).unwrap().files.is_empty());
}

#[test]
fn deleting_untracked_baseline_still_needs_review() {
    let repo = tmp("delete-untracked");
    if !init_git_commit(&repo.0, &[("tracked.txt", "head\n")]) {
        return;
    }
    std::fs::write(repo.0.join("loose.txt"), "user\n").unwrap();
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();

    std::fs::remove_file(repo.0.join("loose.txt")).unwrap();
    record(&store, "s1", &cwd, &["loose.txt"]);
    assert_eq!(
        relatives(&store.status("s1", &cwd).unwrap()),
        vec!["loose.txt"]
    );
}

#[test]
fn session_stats_match_git_not_edit_churn() {
    let repo = tmp("stats-churn");
    if !init_git_commit(&repo.0, &[("a.txt", "head\n")]) {
        return;
    }
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();

    std::fs::write(repo.0.join("a.txt"), "one\ntwo\nthree\nfour\n").unwrap();
    record(&store, "s1", &cwd, &["a.txt"]);
    std::fs::write(repo.0.join("a.txt"), "head\nworld\n").unwrap();
    record(&store, "s1", &cwd, &["a.txt"]);

    let stats = store.stats_for_sessions(&cwd, &["s1".into()]).unwrap();
    let s1 = stats.get("s1").expect("s1 stats");
    assert_eq!(s1.files, 1);
    assert_eq!(s1.additions, 1);
    assert_eq!(s1.deletions, 0);
}

#[test]
fn session_stats_are_scoped_to_touched_files() {
    let repo = tmp("stats-scoped");
    if !init_git_commit(&repo.0, &[("a.txt", "a\n"), ("b.txt", "b\n")]) {
        return;
    }
    std::fs::write(repo.0.join("b.txt"), "user\n").unwrap();
    let cwd = repo.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("s1", &cwd).unwrap();

    std::fs::write(repo.0.join("a.txt"), "a\nA\n").unwrap();
    record(&store, "s1", &cwd, &["a.txt"]);

    let stats = store.stats_for_sessions(&cwd, &["s1".into()]).unwrap();
    let s1 = stats.get("s1").expect("s1 stats");
    assert_eq!(s1.files, 1);
    assert_eq!(s1.additions, 1);
    assert_eq!(s1.deletions, 0);
    assert_eq!(relatives(&store.status("s1", &cwd).unwrap()), vec!["a.txt"]);
}

#[test]
fn isolated_worker_delta_applies_idempotently_to_matching_baseline() {
    let source = tmp("apply-source");
    let target = tmp("apply-target");
    if !init_git_commit(&source.0, &[("a.txt", "head\n")]) {
        return;
    }
    let source_path = source.0.to_string_lossy().into_owned();
    let target_path = target.0.to_string_lossy().into_owned();
    if !git(&source.0, &["clone", &source_path, &target_path]) {
        return;
    }
    std::fs::write(source.0.join("a.txt"), "user baseline\n").unwrap();
    std::fs::write(target.0.join("a.txt"), "user baseline\n").unwrap();
    let from = source.0.to_string_lossy().into_owned();
    let to = target.0.to_string_lossy().into_owned();
    let (_root, store) = store();

    store.ensure("worker", &from).unwrap();
    assert!(store.cleanup_safe("worker", &from).unwrap());
    store.prepare("worker", &from, &["a.txt".into()]).unwrap();
    std::fs::write(source.0.join("a.txt"), "worker result\n").unwrap();
    store.capture("worker", &from, &["a.txt".into()]).unwrap();
    assert!(!store.cleanup_safe("worker", &from).unwrap());

    let applied = store.apply("worker", &from, &to).unwrap();
    assert_eq!(applied.files, ["a.txt"]);
    assert_eq!(applied.already_applied, 0);
    assert_eq!(
        std::fs::read_to_string(target.0.join("a.txt")).unwrap(),
        "worker result\n"
    );
    let retried = store.apply("worker", &from, &to).unwrap();
    assert_eq!(retried.already_applied, 1);
}

#[test]
fn isolated_worker_integration_keeps_both_sides_on_conflict_or_unknown_edit() {
    let source = tmp("apply-conflict-source");
    let target = tmp("apply-conflict-target");
    if !init_git_commit(&source.0, &[("a.txt", "head\n")]) {
        return;
    }
    let source_path = source.0.to_string_lossy().into_owned();
    let target_path = target.0.to_string_lossy().into_owned();
    if !git(&source.0, &["clone", &source_path, &target_path]) {
        return;
    }
    let from = source.0.to_string_lossy().into_owned();
    let to = target.0.to_string_lossy().into_owned();
    let (_root, store) = store();
    store.ensure("worker", &from).unwrap();
    store.prepare("worker", &from, &["a.txt".into()]).unwrap();
    std::fs::write(source.0.join("a.txt"), "worker\n").unwrap();
    store.capture("worker", &from, &["a.txt".into()]).unwrap();
    std::fs::write(target.0.join("a.txt"), "lead changed\n").unwrap();

    let conflict = store.apply("worker", &from, &to).unwrap_err();
    assert!(conflict.to_string().contains("lead checkout changed"));
    assert_eq!(
        std::fs::read_to_string(source.0.join("a.txt")).unwrap(),
        "worker\n"
    );
    assert_eq!(
        std::fs::read_to_string(target.0.join("a.txt")).unwrap(),
        "lead changed\n"
    );

    std::fs::write(source.0.join("unreported.txt"), "unknown\n").unwrap();
    assert!(!store.cleanup_safe("worker", &from).unwrap());
    assert!(store
        .apply("worker", &from, &to)
        .unwrap_err()
        .to_string()
        .contains("not captured"));
}

#[test]
fn rejects_invalid_session_id() {
    let err = validate_id("../x", "session").unwrap_err();
    assert!(err.to_string().contains("Invalid"));
}

#[test]
fn state_blob_path_rejects_traversal_and_dot_segments() {
    let root = Path::new("/checkpoints");
    for relative in ["", "/abs", "..", "a/../b", "./a", "a/./b", "a//b"] {
        assert!(
            state_blob_path(root, relative).is_err(),
            "accepted {relative:?}"
        );
    }
    assert_eq!(
        state_blob_path(root, "a/b.txt").unwrap(),
        root.join("a/b.txt")
    );
}

#[test]
fn unreadable_snapshot_is_not_reported_as_missing() {
    let (_root, store) = store();
    let blobs = store.session_dir("s1").join("files");
    let path = state_blob_path(&blobs, "a.txt").unwrap();
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    // Reading a directory fails; that must not be confused with an absent blob.
    std::fs::create_dir(&path).unwrap();
    assert_eq!(
        read_snapshot_at(&blobs, "a.txt", SnapshotKind::Contents),
        FileState::Skipped
    );
}

#[cfg(unix)]
#[test]
fn worktree_read_does_not_follow_symlinks_outside_the_project() {
    use std::os::unix::fs::symlink;
    let outside = tmp("outside");
    std::fs::write(outside.0.join("secret.txt"), "secret\n").unwrap();
    let project = tmp("symlink-project");
    symlink(outside.0.join("secret.txt"), project.0.join("link.txt")).unwrap();
    assert_eq!(read_worktree(&project.0, "link.txt"), FileState::Skipped);
}

#[test]
fn removing_a_non_empty_directory_refuses_instead_of_deleting_user_work() {
    let project = tmp("remove-dir");
    let dir = project.0.join("generated");
    std::fs::create_dir(&dir).unwrap();
    std::fs::write(dir.join("user.txt"), "keep me\n").unwrap();

    let err = remove_worktree(&project.0, "generated").unwrap_err();
    assert!(err.to_string().contains("non-empty"), "unexpected: {err}");
    assert_eq!(
        std::fs::read_to_string(dir.join("user.txt")).unwrap(),
        "keep me\n"
    );

    std::fs::remove_file(dir.join("user.txt")).unwrap();
    remove_worktree(&project.0, "generated").unwrap();
    assert!(!dir.exists());
}

#[test]
fn worktree_writes_are_atomic_and_leave_no_temporary_files() {
    let blobs = tmp("atomic-worktree");
    let path = blobs.0.join("a.txt");
    std::fs::write(&path, "old\n").unwrap();

    write_worktree(&path, b"new\n").unwrap();

    assert_eq!(std::fs::read_to_string(&path).unwrap(), "new\n");
    let leftovers = std::fs::read_dir(&blobs.0)
        .unwrap()
        .filter(|entry| {
            entry
                .as_ref()
                .unwrap()
                .file_name()
                .to_string_lossy()
                .contains("kc-tmp")
        })
        .count();
    assert_eq!(leftovers, 0);
}
