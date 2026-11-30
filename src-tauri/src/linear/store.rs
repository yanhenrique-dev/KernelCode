//! Token storage for the Linear API key.
//!
//! Tokens live in the app data directory with the same private-file helper the
//! other integrations use; the file name is part of the upgrade contract.

use std::fs;
use std::path::PathBuf;

use tauri::AppHandle;

use crate::error::{AppError, AppResult};

pub(super) fn token_path(app: &AppHandle) -> AppResult<PathBuf> {
    Ok(crate::app_paths::data_dir(app)?.join("linear-token"))
}

pub(super) fn read_token(app: &AppHandle) -> AppResult<Option<String>> {
    let path = token_path(app)?;
    match fs::read_to_string(&path) {
        Ok(raw) => {
            let token = raw.trim().to_string();
            if token.is_empty() {
                Ok(None)
            } else {
                Ok(Some(token))
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string().into()),
    }
}

pub(super) fn require_token(app: &AppHandle) -> AppResult<String> {
    read_token(app)?
        .ok_or_else(|| "Connect Linear in Settings".to_string())
        .map_err(AppError::from)
}

pub(super) fn write_token(app: &AppHandle, token: &str) -> AppResult<()> {
    let path = token_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    crate::app_paths::write_private_file(&path, token)
}

pub(super) fn delete_token(app: &AppHandle) -> AppResult<()> {
    let path = token_path(app)?;
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string().into()),
    }
}
