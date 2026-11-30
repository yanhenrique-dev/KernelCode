//! The identity behind the OpenCode installation on this machine.
//!
//! OpenCode stores the signed-in account in its own SQLite database. The UI
//! only needs the e-mail and a human label, so this reads those two fields
//! read-only and never opens a provider secret.

use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;

use crate::error::AppResult;

/// The active account OpenCode uses for new work.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenCodeAccount {
    pub email: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub organization: Option<String>,
}

fn resolve_data_dir(xdg_data_home: Option<String>, home: Option<String>) -> Option<PathBuf> {
    if let Some(root) = xdg_data_home {
        let root = PathBuf::from(root);
        if root.is_absolute() {
            return Some(root.join("opencode"));
        }
    }
    home.map(|home| PathBuf::from(home).join(".local/share/opencode"))
}

fn data_dir() -> Option<PathBuf> {
    resolve_data_dir(std::env::var("XDG_DATA_HOME").ok(), crate::dirs_home())
}

fn clean_text(value: Option<String>, max: usize) -> Option<String> {
    let value = value?.trim().to_string();
    if value.is_empty() || value.len() > max || value.chars().any(char::is_control) {
        return None;
    }
    Some(value)
}

fn clean_email(value: Option<String>) -> Option<String> {
    let email = clean_text(value, 320)?;
    if !email.contains('@') || email.chars().any(char::is_whitespace) {
        return None;
    }
    Some(email)
}

fn account_from_connection(connection: &Connection) -> AppResult<Option<OpenCodeAccount>> {
    // Credentials carry the console account metadata, including the e-mail.
    // Prefer the active one; older databases may not have `active` set.
    let credential = connection
        .query_row(
            "SELECT label,
                    json_extract(value, '$.metadata.email'),
                    json_extract(value, '$.metadata.orgName')
             FROM credential
             WHERE json_extract(value, '$.metadata.email') IS NOT NULL
             ORDER BY coalesce(active, 0) DESC, time_updated DESC
             LIMIT 1",
            [],
            |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            },
        )
        .optional()?;

    if let Some((label, email, organization)) = credential {
        if let Some(email) = clean_email(email) {
            return Ok(Some(OpenCodeAccount {
                email,
                label: clean_text(label, 120),
                organization: clean_text(organization, 120),
            }));
        }
    }

    let email = connection
        .query_row(
            "SELECT email FROM account ORDER BY time_updated DESC LIMIT 1",
            [],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()?
        .flatten();

    Ok(clean_email(email).map(|email| OpenCodeAccount {
        email,
        label: None,
        organization: None,
    }))
}

fn read_account(path: &Path) -> AppResult<Option<OpenCodeAccount>> {
    let connection = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;
    connection.busy_timeout(Duration::from_millis(1_500))?;
    account_from_connection(&connection)
}

/// Read the active OpenCode account for display in Settings and usage.
///
/// A missing database, a locked database, or an installation without an
/// account is not an error: the UI simply has no identity to show.
#[tauri::command(async)]
pub fn opencode_account() -> AppResult<Option<OpenCodeAccount>> {
    let Some(path) = data_dir().map(|dir| dir.join("opencode.db")) else {
        return Ok(None);
    };
    if !path.is_file() {
        return Ok(None);
    }
    Ok(read_account(&path).unwrap_or(None))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch_db(name: &str) -> (PathBuf, PathBuf) {
        let dir = std::env::temp_dir().join(format!(
            "kernelcode-opencode-account-{name}-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("opencode.db");
        (dir, path)
    }

    fn create_schema(path: &Path) {
        let connection = Connection::open(path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE credential (
                    id TEXT PRIMARY KEY,
                    label TEXT NOT NULL,
                    value TEXT NOT NULL,
                    active INTEGER,
                    time_updated INTEGER NOT NULL
                );
                CREATE TABLE account (
                    id TEXT PRIMARY KEY,
                    email TEXT NOT NULL,
                    time_updated INTEGER NOT NULL
                );",
            )
            .unwrap();
    }

    #[test]
    fn resolves_the_data_dir_from_xdg_then_home() {
        assert_eq!(
            resolve_data_dir(Some("/xdg".into()), Some("/home/me".into())),
            Some(PathBuf::from("/xdg/opencode"))
        );
        assert_eq!(
            resolve_data_dir(None, Some("/home/me".into())),
            Some(PathBuf::from("/home/me/.local/share/opencode"))
        );
        assert_eq!(resolve_data_dir(Some("relative".into()), None), None);
    }

    #[test]
    fn reads_the_active_credential_email_without_touching_tokens() {
        let (dir, path) = scratch_db("credential");
        create_schema(&path);
        let connection = Connection::open(&path).unwrap();
        connection
            .execute(
                "INSERT INTO credential (id, label, value, active, time_updated)
                 VALUES (?1, ?2, ?3, 1, 10)",
                rusqlite::params![
                    "cred_1",
                    "Y. Corp",
                    r#"{"type":"oauth","metadata":{"email":"person@example.com","orgName":"Y. Corp"},"access":"secret"}"#
                ],
            )
            .unwrap();
        drop(connection);

        let account = read_account(&path).unwrap().unwrap();
        assert_eq!(account.email, "person@example.com");
        assert_eq!(account.label.as_deref(), Some("Y. Corp"));
        assert_eq!(account.organization.as_deref(), Some("Y. Corp"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn falls_back_to_the_account_table() {
        let (dir, path) = scratch_db("account");
        create_schema(&path);
        let connection = Connection::open(&path).unwrap();
        connection
            .execute(
                "INSERT INTO account (id, email, time_updated) VALUES (?1, ?2, 10)",
                rusqlite::params!["acc_1", "other@example.com"],
            )
            .unwrap();
        drop(connection);

        let account = read_account(&path).unwrap().unwrap();
        assert_eq!(account.email, "other@example.com");
        assert!(account.label.is_none());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn ignores_invalid_email_metadata() {
        let (dir, path) = scratch_db("invalid");
        create_schema(&path);
        let connection = Connection::open(&path).unwrap();
        connection
            .execute(
                "INSERT INTO credential (id, label, value, active, time_updated)
                 VALUES (?1, ?2, ?3, 1, 10)",
                rusqlite::params![
                    "cred_1",
                    "Broken",
                    r#"{"metadata":{"email":"not an email"}}"#
                ],
            )
            .unwrap();
        drop(connection);

        assert!(read_account(&path).unwrap().is_none());
        let _ = std::fs::remove_dir_all(dir);
    }
}
