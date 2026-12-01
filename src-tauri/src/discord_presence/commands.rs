//! The Rich Presence Tauri commands.

use crate::error::AppResult;

use super::activity::{PresenceActivity, PresenceStatus};
use super::state::DiscordPresence;

/// Replace the activity shown in Discord. `None` clears it.
#[tauri::command]
pub fn discord_presence_set(
    presence: tauri::State<'_, DiscordPresence>,
    activity: Option<PresenceActivity>,
) -> AppResult<()> {
    presence.set_activity(activity);
    Ok(())
}

#[tauri::command]
pub fn discord_presence_status(presence: tauri::State<'_, DiscordPresence>) -> PresenceStatus {
    presence.status()
}
