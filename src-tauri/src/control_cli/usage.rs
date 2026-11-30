//! Help text rendered by each control surface.
//!
//! Each template lives next to the actions it documents; this module owns the
//! shell quoting and the executable substitution they share.

mod app;
mod control;
mod notes;

pub use app::app_help;
pub use control::help;
pub use notes::notes_help;

/// Quote for the shell the lead agent actually runs commands in, and only when
/// the path needs it. The path is absolute, so a leading slash means a POSIX
/// shell — where a backslash escapes rather than separates, and so is never
/// safe bare.
pub(super) fn quoted(value: &str) -> String {
    if value
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "._/-:".contains(c))
    {
        value.into()
    } else {
        format!("'{}'", value.replace('\'', r"'\''"))
    }
}

/// Absolute path to this executable, quoted for the calling shell.
fn executable() -> String {
    std::env::current_exe()
        .map(|path| quoted(&path.to_string_lossy()))
        .unwrap_or_else(|_| "kernelcode".into())
}

/// Substitute the quoted executable path into a usage template.
pub(super) fn rendered(template: &str) -> String {
    template.replace("{exe}", &executable())
}
