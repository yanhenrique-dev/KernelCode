//! GitLab token storage.
//!
//! The config lives in the app data directory as `gitlab-config.json`; the
//! file name and the normalization applied on read are part of the upgrade
//! contract.

use std::fs;
use std::path::PathBuf;

use tauri::AppHandle;

use crate::error::{AppError, AppResult};

use super::model::GitlabConfig;
use super::remote::normalize_gitlab_url;

fn config_path(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(crate::app_paths::data_dir(app)?.join("gitlab-config.json"))
}

pub(super) fn read_config(app: &AppHandle) -> AppResult<Option<GitlabConfig>> {
    let path = config_path(app)?;
    match fs::read_to_string(path) {
        Ok(raw) => {
            let mut config: GitlabConfig = serde_json::from_str(&raw)
                .map_err(|_| "GitLab settings are invalid".to_string())?;
            config.url = normalize_gitlab_url(&config.url)?;
            config.token = config.token.trim().to_string();
            if config.token.is_empty() {
                Ok(None)
            } else {
                Ok(Some(config))
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string().into()),
    }
}

pub(super) fn require_config(app: &AppHandle) -> AppResult<GitlabConfig> {
    read_config(app)?
        .ok_or_else(|| "Connect GitLab in Settings".to_string())
        .map_err(AppError::from)
}

pub(super) fn write_config(app: &AppHandle, config: &GitlabConfig) -> AppResult<()> {
    let path = config_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let value = serde_json::to_string(config).map_err(|error| error.to_string())?;
    crate::app_paths::write_private_file(&path, &value)
}

pub(super) fn delete_config(app: &AppHandle) -> AppResult<()> {
    let path = config_path(app)?;
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string().into()),
    }
}
