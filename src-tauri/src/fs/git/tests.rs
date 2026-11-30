use std::collections::HashMap;

use super::*;

#[test]
fn literal_z_paths_keep_surrounding_whitespace() {
    // `-z` emits literal filenames: trimming would make a discard or diff
    // target a different file than the one git reported.
    assert_eq!(literal_diff_path(" spaced name.txt"), " spaced name.txt");
    assert_eq!(literal_diff_path("trailing "), "trailing ");
    assert_eq!(literal_diff_path(""), "");
}

#[test]
fn numstat_z_rename_uses_the_destination_path() {
    let mut files = HashMap::new();
    // A rename is `add TAB del TAB NUL old NUL new NUL` under `-z`.
    add_numstat_map("2\t1\t\0old name\0new name\0", &mut files);
    let added = files.get("new name").expect("rename destination recorded");
    assert_eq!((added.additions, added.deletions), (2, 1));
    assert!(!files.contains_key("old name"));
}

#[test]
fn name_status_z_preserves_a_leading_space() {
    let mut statuses = HashMap::new();
    add_name_status("A\0 spaced name.txt\0", &mut statuses);
    assert_eq!(statuses.get(" spaced name.txt"), Some(&"added"));
}

/// Keeps the flag on every git call. A behavioural test would need a
/// repository whose `core.fsmonitor` runs a program, which depends on the
/// installed git version; the flag is what makes the difference.
#[test]
fn discard_outside_a_repository_keeps_the_file() {
    let root = std::env::temp_dir().join(format!("kernelcode-discard-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("kept.txt"), "keep").unwrap();

    let result = git_discard_file_for(&root, "kept.txt");

    assert!(result.is_err(), "a plain folder is not a repository");
    assert!(root.join("kept.txt").exists(), "the file must survive");

    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn every_git_command_disables_the_repository_fsmonitor() {
    let cmd = git_cmd();
    let args: Vec<String> = cmd
        .get_args()
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    assert!(
        args.windows(2)
            .any(|pair| pair == ["-c", "core.fsmonitor=false"]),
        "{args:?}"
    );
}
