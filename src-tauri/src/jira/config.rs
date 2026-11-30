//! Jira site normalization and API-token storage.
//!
//! The config lives in the app data directory as `jira-config.json`; the file
//! name and the trims applied on read are part of the upgrade contract.

use std::fs;
use std::path::PathBuf;

use tauri::AppHandle;

use crate::error::{AppError, AppResult};

use super::model::{JiraConfig, JiraStatus};

pub(super) fn status_for(config: Option<&JiraConfig>) -> JiraStatus {
    JiraStatus {
        connected: config.is_some(),
        site: config.map(|config| config.site.clone()).unwrap_or_default(),
        email: config
            .map(|config| config.email.clone())
            .unwrap_or_default(),
    }
}

pub(super) fn normalize_jira_site(raw: &str) -> AppResult<String> {
    let raw = raw.trim().trim_end_matches('/');
    if raw.is_empty() {
        return Err("Enter your Jira site (e.g. yourteam.atlassian.net)".into());
    }
    // Bare `yourteam` becomes the Atlassian Cloud site.
    let with_scheme = if raw.contains("://") {
        raw.to_string()
    } else if raw.contains('.') {
        format!("https://{raw}")
    } else {
        format!("https://{raw}.atlassian.net")
    };
    let url = url::Url::parse(&with_scheme).map_err(|_| "Jira site is invalid".to_string())?;
    // The API token travels on every request as Basic auth.
    if url.scheme() != "https" {
        return Err("Jira site must use HTTPS".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Jira site is invalid".into());
    }
    let host = url
        .host_str()
        .filter(|host| !host.is_empty())
        .ok_or_else(|| "Jira site is invalid".to_string())?;
    Ok(match url.port() {
        Some(port) => format!("https://{}:{port}", host.to_ascii_lowercase()),
        None => format!("https://{}", host.to_ascii_lowercase()),
    })
}

fn config_path(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(crate::app_paths::data_dir(app)?.join("jira-config.json"))
}

pub(super) fn read_config(app: &AppHandle) -> AppResult<Option<JiraConfig>> {
    let path = config_path(app)?;
    match fs::read_to_string(path) {
        Ok(raw) => {
            let mut config: JiraConfig =
                serde_json::from_str(&raw).map_err(|_| "Jira settings are invalid".to_string())?;
            config.site = normalize_jira_site(&config.site)?;
            config.email = config.email.trim().to_string();
            config.token = config.token.trim().to_string();
            if config.token.is_empty() || config.email.is_empty() {
                Ok(None)
            } else {
                Ok(Some(config))
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string().into()),
    }
}

pub(super) fn require_config(app: &AppHandle) -> AppResult<JiraConfig> {
    read_config(app)?
        .ok_or_else(|| "Connect Jira in Settings".to_string())
        .map_err(AppError::from)
}

pub(super) fn write_config(app: &AppHandle, config: &JiraConfig) -> AppResult<()> {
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
