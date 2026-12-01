//! Shell selection and working-directory resolution for a new terminal.

use crate::dirs_home;
use crate::fs::expand_home;

pub(super) fn working_dir(cwd: &str) -> std::path::PathBuf {
    let path = expand_home(cwd);
    if path.is_dir() {
        return path;
    }
    dirs_home().map(std::path::PathBuf::from).unwrap_or(path)
}

/// A shell is usable when it is an absolute path to an executable file, and
/// not one of the passwd stubs (`nologin`, `false`) that exit before a prompt
/// shows up.
pub(super) fn usable_shell(shell: &str) -> bool {
    use std::os::unix::fs::PermissionsExt;

    let path = std::path::Path::new(shell);
    if !path.is_absolute() {
        return false;
    }
    if matches!(
        path.file_name().and_then(|name| name.to_str()),
        Some("nologin" | "false")
    ) {
        return false;
    }
    std::fs::metadata(path)
        .map(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

pub(super) fn default_shell() -> (String, Vec<String>) {
    // A GUI launch often has no SHELL; the user's passwd entry is the
    // truth before guessing bash. Both can point at `nologin` or a missing
    // file, so each candidate is validated and the last resort is `/bin/sh`.
    let shell = std::env::var("SHELL")
        .ok()
        .filter(|shell| usable_shell(shell))
        .or_else(|| {
            crate::passwd_identity()
                .map(|identity| identity.shell)
                .filter(|shell| usable_shell(shell))
        })
        .or_else(|| {
            ["/bin/bash", "/bin/sh"]
                .into_iter()
                .find(|shell| usable_shell(shell))
                .map(str::to_string)
        })
        .unwrap_or_else(|| "/bin/sh".into());
    let args = login_args(&shell)
        .iter()
        .map(|arg| (*arg).to_string())
        .collect();
    (shell, args)
}

pub(super) fn login_args(shell: &str) -> &'static [&'static str] {
    match std::path::Path::new(shell)
        .file_stem()
        .and_then(|name| name.to_str())
        .unwrap_or(shell)
    {
        "zsh" | "bash" | "sh" | "fish" => &["-l"],
        _ => &[],
    }
}
