//! Turn ref naming and path validation for recorded and edited files.

use std::path::Path;

use crate::error::AppResult;
use crate::fs::{expand_home, path_to_js};

use super::model::{RecordedTurn, TurnReview};

pub(super) fn completed_turn(review: &TurnReview) -> AppResult<&RecordedTurn> {
    let turn = review
        .active
        .as_ref()
        .or(review.latest.as_ref())
        .ok_or("No recorded turn is available")?;
    if let Some(error) = &turn.error {
        return Err(format!("Could not record workspace changes: {error}").into());
    }
    if review.active.is_some() {
        return Err("The turn ended without a final workspace checkpoint".into());
    }
    if turn.before.is_none() || turn.after.is_none() {
        return Err("The turn's workspace checkpoints are incomplete".into());
    }
    Ok(turn)
}

pub(super) fn turn_ref(session: &str, turn: &str, side: &str) -> String {
    format!("refs/kernelcode/checkpoints/{session}/{turn}/{side}")
}

// Git's NUL-delimited output already contains literal paths. Never trim them
// or interpret rename notation: those characters can be part of a filename.
pub(super) fn resolve_turn_path(relative: &str) -> AppResult<String> {
    if relative.is_empty()
        || relative.contains('\0')
        || Path::new(relative).is_absolute()
        || Path::new(relative)
            .components()
            .any(|part| !matches!(part, std::path::Component::Normal(_)))
        || relative
            .split('/')
            .any(|part| part.is_empty() || matches!(part, "." | ".." | ".git"))
    {
        return Err("Invalid checkpoint path".into());
    }
    Ok(relative.into())
}

pub(super) fn resolve_edit_path(workspace: &Path, root: &Path, path: &str) -> AppResult<String> {
    let path = expand_home(path);
    let relative = if path.is_absolute() {
        let relative = path
            .strip_prefix(workspace)
            .or_else(|_| path.strip_prefix(root))
            .map_err(|_| "Path is outside the project")?;
        path_to_js(relative)
    } else {
        path_to_js(&path)
    };
    resolve_turn_path(&relative)
}
