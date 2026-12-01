//! The two Tauri commands exposed for MCP configuration.
//!
//! Each command keeps its original validation, blocking work and error
//! wording; persistence and discovery live in the sibling modules.

use std::path::{Path, PathBuf};

use crate::dirs_home;
use crate::error::AppResult;
use crate::fs::expand_home;

use super::config::{opencode_config_path, server_from_json, write_opencode_server};
use super::discovery::discover;
use super::model::McpConnection;

#[tauri::command]
pub(crate) async fn mcp_add(
    cwd: String,
    provider: String,
    scope: String,
    name: String,
    config: String,
) -> AppResult<()> {
    if provider != "opencode" {
        return Err("Unsupported MCP provider".into());
    }
    let (name, server) = server_from_json(&name, &config)?;
    tauri::async_runtime::spawn_blocking(move || {
        let project = expand_home(&cwd);
        if !project.is_dir() {
            return Err("Project directory does not exist".into());
        }
        if !matches!(scope.as_str(), "user" | "project") {
            return Err("Invalid OpenCode MCP scope".into());
        }
        let override_path = std::env::var_os("OPENCODE_CONFIG").map(PathBuf::from);
        let path = opencode_config_path(&project, &scope, override_path.as_deref())?;
        write_opencode_server(&path, &name, server)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn mcp_discover(cwd: String) -> AppResult<Vec<McpConnection>> {
    tauri::async_runtime::spawn_blocking(move || {
        let home = dirs_home().ok_or("Home directory not found")?;
        let project = expand_home(&cwd);
        let opencode_config = std::env::var_os("OPENCODE_CONFIG").map(PathBuf::from);
        Ok(discover(
            Path::new(&home),
            &project,
            opencode_config.as_deref(),
            None,
        ))
    })
    .await
    .map_err(|e| e.to_string())?
}
