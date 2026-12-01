//! Behavior pins for both engines, cancellation and pathspec handling.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use super::cache::{begin_search, cancel_search, finish_search};
use super::engine::search_project_sync;
use super::git::{git_grep, git_grep_capped};
use super::matcher::find_on_line;
use super::model::SearchOptions;
use super::scan::scan_files;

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
            "kernelcode-search-{label}-{}-{stamp}-{seq}",
            std::process::id()
        ));
        match std::fs::create_dir(&dir) {
            Ok(()) => return Tmp(dir),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => panic!("{error}"),
        }
    }
}

fn git(dir: &Path, args: &[&str]) -> bool {
    Command::new("git")
        .args(args)
        .current_dir(dir)
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

fn options(dir: &Path, query: &str) -> SearchOptions {
    SearchOptions {
        cwd: dir.to_string_lossy().into_owned(),
        query: query.to_string(),
        case_sensitive: true,
        whole_word: false,
        regex: false,
        include: None,
        exclude: None,
        search_id: String::new(),
    }
}

#[test]
fn whole_word_search_survives_lowercase_length_changes() {
    let mut opts = options(Path::new("."), "i");
    opts.case_sensitive = false;
    opts.whole_word = true;
    // Must not panic on the byte offset from `İstanbul`.to_lowercase().
    let _ = find_on_line("İstanbul", "i", &opts);
}

#[test]
fn git_grep_skips_binary_hits_instead_of_corrupting_the_stream() {
    let dir = tmp("grep-binary");
    if !git(&dir.0, &["init", "-q"]) {
        return;
    }
    std::fs::write(dir.0.join("aaa.bin"), b"needle\0binary\n").unwrap();
    std::fs::write(dir.0.join("zzz.txt"), "needle text\n").unwrap();
    // git grep only searches what the index knows about.
    if !git(&dir.0, &["add", "."]) {
        return;
    }

    let cancel = AtomicBool::new(false);
    let result = git_grep_capped(
        &dir.0,
        &options(&dir.0, "needle"),
        "needle",
        1 << 20,
        &cancel,
    )
    .expect("a git work tree answers from git grep");

    assert_eq!(
        result
            .matches
            .iter()
            .map(|entry| entry.relative.as_str())
            .collect::<Vec<_>>(),
        vec!["zzz.txt"]
    );
}

#[test]
fn whole_word_matches_at_the_start_and_end_of_a_line() {
    let mut opts = options(Path::new("."), "needle");
    opts.whole_word = true;
    assert_eq!(find_on_line("needle here", "needle", &opts), Some(1));
    assert_eq!(find_on_line("here needle", "needle", &opts), Some(6));
    assert_eq!(find_on_line("needles here", "needle", &opts), None);
    assert_eq!(find_on_line("aneedle here", "needle", &opts), None);
}

#[test]
fn a_cancelled_fallback_scan_returns_no_matches() {
    // No git index, so the search has to enumerate the tree itself.
    let dir = tmp("scan-files-cancelled");
    std::fs::write(dir.0.join("app.ts"), "const needle = 1;\n").unwrap();

    // Cancelled before the scan starts: the up-front guard in
    // `scan_files` answers, and the listing is never touched.
    let cancelled = AtomicBool::new(true);
    let result = scan_files(&dir.0, &options(&dir.0, "needle"), "needle", &cancelled).unwrap();
    assert!(result.matches.is_empty());
    assert!(!result.truncated);

    // Same tree, not cancelled: the scan does find the match, so the
    // assertions above are about cancellation and not an empty directory.
    let live = AtomicBool::new(false);
    let found = scan_files(&dir.0, &options(&dir.0, "needle"), "needle", &live).unwrap();
    assert_eq!(found.matches.len(), 1);
    assert!(!found.truncated);
}

#[test]
fn the_cancellable_listing_reports_nothing_once_cancelled() {
    let dir = tmp("listing-cancelled");
    std::fs::write(dir.0.join("app.ts"), "x\n").unwrap();
    let cancel = AtomicBool::new(true);

    let files =
        crate::fs::list_project_files_sync_cancellable(&dir.0.to_string_lossy(), Some(&cancel))
            .unwrap();

    assert!(files.is_empty());
}

#[test]
fn a_cancelled_git_listing_does_not_scan_the_index() {
    let dir = tmp("listing-git-cancelled");
    if !git(&dir.0, &["init", "--quiet"]) {
        return;
    }
    std::fs::write(dir.0.join("app.ts"), "const needle = 1;\n").unwrap();
    assert!(git(&dir.0, &["add", "app.ts"]));

    let cancel = AtomicBool::new(true);
    let files =
        crate::fs::list_project_files_sync_cancellable(&dir.0.to_string_lossy(), Some(&cancel))
            .unwrap();
    assert!(files.is_empty());

    let live = AtomicBool::new(false);
    let listed =
        crate::fs::list_project_files_sync_cancellable(&dir.0.to_string_lossy(), Some(&live))
            .unwrap();
    assert!(listed.iter().any(|file| file.relative == "app.ts"));
}

#[test]
fn git_grep_stops_reading_at_the_output_cap() {
    let dir = tmp("git-grep-cap");
    if !git(&dir.0, &["init", "--quiet"]) {
        return;
    }
    let body = "find me\n".repeat(2_000);
    std::fs::write(dir.0.join("many.txt"), &body).unwrap();
    assert!(git(&dir.0, &["add", "many.txt"]));

    let result = git_grep_capped(
        &dir.0,
        &options(&dir.0, "find me"),
        "find me",
        256,
        &AtomicBool::new(false),
    )
    .unwrap();

    assert!(result.truncated);
    assert!(!result.matches.is_empty());
    assert!(result.matches.len() < 2_000);
    assert!(result
        .matches
        .iter()
        .all(|found| found.preview == "find me" && found.line > 0));
}

#[test]
fn git_grep_no_match_is_still_an_empty_success() {
    let dir = tmp("git-grep-empty");
    if !git(&dir.0, &["init", "--quiet"]) {
        return;
    }
    std::fs::write(dir.0.join("empty.txt"), "nothing here\n").unwrap();
    assert!(git(&dir.0, &["add", "empty.txt"]));

    let result = git_grep_capped(
        &dir.0,
        &options(&dir.0, "absent"),
        "absent",
        256,
        &AtomicBool::new(false),
    )
    .unwrap();

    assert!(result.matches.is_empty());
    assert!(!result.truncated);
}

#[test]
fn git_grep_cancelled_search_returns_empty_instead_of_falling_back() {
    let dir = tmp("git-grep-cancelled");
    if !git(&dir.0, &["init", "--quiet"]) {
        return;
    }
    std::fs::write(dir.0.join("many.txt"), "find me\n".repeat(100)).unwrap();
    assert!(git(&dir.0, &["add", "many.txt"]));

    let result = git_grep_capped(
        &dir.0,
        &options(&dir.0, "find me"),
        "find me",
        256,
        &AtomicBool::new(true),
    )
    .unwrap();

    assert!(result.matches.is_empty());
    assert!(!result.truncated);
}

#[test]
fn a_new_search_cancels_the_previous_owner() {
    let dir = tmp("search-cancel-owner");
    let first = begin_search(&dir.0, "owner");
    let second = begin_search(&dir.0, "owner");

    assert!(first.load(Ordering::Acquire));
    assert!(!second.load(Ordering::Acquire));

    cancel_search(&dir.0, "owner");
    assert!(second.load(Ordering::Acquire));

    finish_search(&dir.0, "owner", &first);
    finish_search(&dir.0, "owner", &second);
}

#[test]
fn cancelling_one_project_search_does_not_cancel_another() {
    let dir = tmp("search-cancel-isolated");
    let first = begin_search(&dir.0, "first");
    let second = begin_search(&dir.0, "second");

    cancel_search(&dir.0, "first");

    assert!(first.load(Ordering::Acquire));
    assert!(!second.load(Ordering::Acquire));
    finish_search(&dir.0, "first", &first);
    finish_search(&dir.0, "second", &second);
}

#[test]
fn git_grep_treats_hyphen_prefixed_include_as_pathspec() {
    let dir = tmp("hyphen-pathspec");
    if !git(&dir.0, &["init", "--quiet"]) {
        return;
    }
    // `-l` is both a valid file name and git grep's files-with-matches flag.
    std::fs::write(dir.0.join("-l"), "find me\n").unwrap();
    std::fs::write(dir.0.join("other.txt"), "find me too\n").unwrap();
    assert!(git(&dir.0, &["add", "--", "-l", "other.txt"]));

    let result = git_grep(
        &dir.0,
        &SearchOptions {
            include: Some("-l".to_string()),
            ..options(&dir.0, "find me")
        },
        "find me",
        &AtomicBool::new(false),
    )
    .unwrap();

    assert_eq!(result.matches.len(), 1);
    assert_eq!(result.matches[0].relative, "-l");
    assert_eq!(result.matches[0].preview, "find me");
}

#[test]
fn regex_search_outside_a_repository_reports_an_error() {
    let dir = tmp("regex-no-repo");
    std::fs::write(dir.0.join("app.ts"), "const needle = 1;\n").unwrap();
    let live = AtomicBool::new(false);

    let mut opts = options(&dir.0, "needle");
    opts.regex = true;
    let error = search_project_sync(&dir.0, &opts, &live).unwrap_err();
    assert!(
        error.to_string().contains("requires a Git repository"),
        "unexpected error: {error}"
    );

    // A literal search still falls back to the filesystem scan.
    let found = search_project_sync(&dir.0, &options(&dir.0, "needle"), &live).unwrap();
    assert_eq!(found.matches.len(), 1);
}
