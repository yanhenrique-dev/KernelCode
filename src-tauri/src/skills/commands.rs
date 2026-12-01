//! The single Tauri command exposed for skills.
//!
//! It keeps its original validation and error behavior; discovery is delegated
//! to the scanner in `discovery`.

use std::path::PathBuf;

use crate::dirs_home;
use crate::error::AppResult;
use crate::fs::expand_home;

use super::discovery::list_skills_from;
use super::model::DiscoveredSkill;

/// Skills visible for the open project, mirroring the official v2 discovery
/// roots from low to high precedence so the later source wins for the same id:
/// `~/.claude/skills`, `<project>/.claude/skills`, `~/.agents/skills`,
/// `<project>/.agents/skills`, `~/.config/opencode/skills` and
/// `<project>/.opencode/skills`. The `skills` array in the user and project
/// config adds explicit roots on top of those, with relative entries resolved
/// against the project directory. Excludes disabled paths before the id dedupe
/// so a lower-priority enabled skill with the same id can fall through.
#[tauri::command(async)]
pub fn list_skills(
    cwd: String,
    disabled_paths: Option<Vec<String>>,
) -> AppResult<Vec<DiscoveredSkill>> {
    let project = expand_home(&cwd);
    let home = dirs_home().map(PathBuf::from);
    Ok(list_skills_from(
        &project,
        home.as_deref(),
        None,
        disabled_paths.as_deref(),
    ))
}
