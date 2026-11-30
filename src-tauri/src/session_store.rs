use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

#[cfg(test)]
use std::sync::atomic::Ordering;
#[cfg(test)]
use std::sync::Arc;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager};

use crate::error::{AppError, AppResult};

mod migrations;
mod orchestration;
mod records;
mod search;
mod upsert;
mod workspace;
use migrations::migrate;
use orchestration::ensure_orchestration_history;
#[cfg(test)]
use orchestration::remember_worker;
pub(crate) use orchestration::save_orchestration;
#[cfg(test)]
use orchestration::{orchestration_summary, worker_parent};
pub use records::*;
#[cfg(test)]
use records::{
    delete_session, list_by_project, list_linked, rebase_project, set_archived,
    set_linked_work_item, set_pinned,
};
pub(crate) use records::{get_session, get_session_metadata};
#[cfg(test)]
use rusqlite::params;
pub use search::*;
#[cfg(test)]
use search::{
    begin_session_search, cancel_owned_session_search, end_session_search, search_sessions,
    search_sessions_sql, search_sessions_with_connection, search_store,
    session_search_token_registered,
};
#[cfg(test)]
pub(crate) use upsert::upsert_session;
pub use upsert::*;
pub(crate) use upsert::{git_info_for_session, upsert_session_with_git};
pub use workspace::*;
#[cfg(test)]
use workspace::{
    get_workspace_snapshot, list_in_flight, replace_in_flight, set_workspace_snapshot,
    take_in_flight,
};

/// Tuning for the write connection. `synchronous=NORMAL` under WAL keeps a
/// crashed or killed app consistent; only an OS-wide failure can lose recent
/// transactions, the accepted trade for not fsyncing every keystroke.
const TUNE_PRAGMAS: &str = "PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
PRAGMA cache_size = -16384;
PRAGMA wal_autocheckpoint = 256;";

/// Tuning for the read-only mirror; the queries never write, so they only
/// need a big page cache and patience while the writer holds its turn.
const TUNE_PRAGMAS_READ: &str = "PRAGMA query_only = ON;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
PRAGMA cache_size = -16384;";

fn restrict_file(path: &Path) -> AppResult<()> {
    {
        use std::os::unix::fs::PermissionsExt;
        match std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600)) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(format!("Could not restrict {}: {error}", path.display()).into())
            }
        }
    }
    Ok(())
}

fn restrict_sqlite_sidecars(path: &Path) {
    for suffix in ["-wal", "-shm"] {
        let mut sidecar = path.as_os_str().to_os_string();
        sidecar.push(suffix);
        let _ = restrict_file(&PathBuf::from(sidecar));
    }
}

pub struct SessionStore {
    conn: Mutex<Connection>,
    read_conn: Mutex<Option<Connection>>,
}

enum StoreOpenError {
    /// SQLITE_CORRUPT or SQLITE_NOTADB: the file is unusable as a database.
    Corrupt,
    Other(AppError),
}

fn is_database_corruption(error: &rusqlite::Error) -> bool {
    matches!(
        error,
        rusqlite::Error::SqliteFailure(failure, _)
            if matches!(
                failure.code,
                rusqlite::ErrorCode::DatabaseCorrupt | rusqlite::ErrorCode::NotADatabase
            )
    )
}

fn store_open_error(error: rusqlite::Error) -> StoreOpenError {
    if is_database_corruption(&error) {
        StoreOpenError::Corrupt
    } else {
        StoreOpenError::Other(error.to_string().into())
    }
}

/// Move the unusable database and its sidecars aside so the app can start on a
/// fresh file without destroying what was there.
fn quarantine_database(path: &Path) -> AppResult<PathBuf> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    let mut target = path.as_os_str().to_os_string();
    target.push(format!(".corrupt-{stamp}"));
    let target = PathBuf::from(target);
    std::fs::rename(path, &target).map_err(|error| error.to_string())?;
    for suffix in ["-wal", "-shm"] {
        let mut sidecar = path.as_os_str().to_os_string();
        sidecar.push(suffix);
        let sidecar = PathBuf::from(sidecar);
        if sidecar.exists() {
            let mut moved = target.as_os_str().to_os_string();
            moved.push(suffix);
            let _ = std::fs::rename(&sidecar, PathBuf::from(moved));
        }
    }
    Ok(target)
}

impl SessionStore {
    pub fn open(path: PathBuf) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            crate::app_paths::ensure_private_dir(parent, true).map_err(|e| e.to_string())?;
        }
        match Self::open_once(&path) {
            Ok(store) => Ok(store),
            Err(StoreOpenError::Other(error)) => Err(error),
            Err(StoreOpenError::Corrupt) => {
                let quarantine = quarantine_database(&path)?;
                eprintln!(
                    "KernelCode: {} was corrupt; moved it to {} and started a new database.",
                    path.display(),
                    quarantine.display()
                );
                // Tests intentionally corrupt a temp database. Showing a
                // desktop notification there looks like a real recovery and
                // alarms the user while cargo test runs; only a real app open
                // should reach the notification center.
                #[cfg(not(test))]
                {
                    let _ = notify_rust::Notification::new()
                        .summary("KernelCode: banco de sessões recuperado")
                        .body(&format!(
                            "O banco estava corrompido e foi movido para {}. Uma base nova foi criada.",
                            quarantine.display()
                        ))
                        .show();
                }
                Self::open_once(&path).map_err(|error| match error {
                    StoreOpenError::Other(error) => error,
                    StoreOpenError::Corrupt => {
                        AppError::from("The session database is still unreadable after recovery")
                    }
                })
            }
        }
    }

    fn open_once(path: &Path) -> Result<Self, StoreOpenError> {
        let conn = Connection::open(path).map_err(store_open_error)?;
        restrict_file(path).map_err(StoreOpenError::Other)?;
        conn.execute_batch(TUNE_PRAGMAS).map_err(store_open_error)?;
        migrate(&conn).map_err(store_open_error)?;
        restrict_sqlite_sidecars(path);
        crate::worktrees::reconcile_removals(&conn).map_err(StoreOpenError::Other)?;
        let read_conn = Connection::open(path).map_err(store_open_error)?;
        read_conn
            .execute_batch(TUNE_PRAGMAS_READ)
            .map_err(store_open_error)?;
        restrict_sqlite_sidecars(path);
        Ok(Self {
            conn: Mutex::new(conn),
            read_conn: Mutex::new(Some(read_conn)),
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        conn.execute_batch(TUNE_PRAGMAS)
            .map_err(|e| e.to_string())?;
        migrate(&conn).map_err(|e| e.to_string())?;
        Ok(Self {
            conn: Mutex::new(conn),
            read_conn: Mutex::new(None),
        })
    }

    pub(crate) fn lock_conn(&self) -> AppResult<std::sync::MutexGuard<'_, Connection>> {
        // A poisoned connection means another thread panicked mid-transaction.
        // Surface that cause instead of a generic "locked" message.
        self.conn
            .lock()
            .map_err(|error| AppError::new(format!("Session store poisoned: {error}")))
    }
}

pub fn init(app: &AppHandle) -> AppResult<()> {
    init_with(
        || crate::app_paths::data_dir(app),
        SessionStore::open,
        |store| {
            app.manage(store);
        },
    )
}

// Keep the complete startup path here so the transcript-read test covers it.
fn init_with(
    data_dir: impl FnOnce() -> AppResult<PathBuf>,
    open: impl FnOnce(PathBuf) -> AppResult<SessionStore>,
    manage: impl FnOnce(SessionStore),
) -> AppResult<()> {
    let store = open(data_dir()?.join("kernelcode.db"))?;
    manage(store);
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionUpsert {
    #[serde(default)]
    pub sidebar_hidden: bool,
    pub id: String,
    pub cwd: String,
    pub harness: String,
    pub model: String,
    pub model_settings: Value,
    pub runtime_mode: String,
    pub title: String,
    #[serde(default)]
    pub provider_session_id: Option<String>,
    #[serde(default)]
    pub provider_account_id: Option<String>,
    pub blocks: Value,
    #[serde(default)]
    pub queued_messages: Vec<Value>,
    #[serde(default)]
    pub queue_status: Option<String>,
    /// Last context-window reading reported by the harness, if any.
    #[serde(default)]
    pub context_used: Option<i64>,
    #[serde(default)]
    pub context_window: Option<i64>,
    /// Split of the last request: prompt, cached prompt and generated tokens.
    #[serde(default)]
    pub context_prompt: Option<i64>,
    #[serde(default)]
    pub context_cached: Option<i64>,
    #[serde(default)]
    pub context_generated: Option<i64>,
    /// Cache writes and reasoning tokens from the last measured request.
    #[serde(default)]
    pub context_cache_write: Option<i64>,
    #[serde(default)]
    pub context_reasoning: Option<i64>,
    #[serde(default)]
    pub branch: Option<String>,
    #[serde(default)]
    pub worktree_cwd: Option<String>,
    #[serde(default)]
    pub worktree_removed: bool,
    #[serde(default)]
    pub linked_work_item: Option<Value>,
    #[serde(default)]
    pub automation_id: Option<String>,
    /// The `updated_at` this client loaded. A different value means another
    /// window wrote the session first; the stale transcript must not replace it.
    #[serde(default)]
    pub expected_updated_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    #[serde(default)]
    pub sidebar_hidden: bool,
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub orchestration_lead_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub orchestration: Option<Value>,
    pub cwd: String,
    pub harness: String,
    pub model: String,
    pub runtime_mode: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider_session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worktree_cwd: Option<String>,
    #[serde(default)]
    pub worktree_removed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    pub additions: i64,
    pub deletions: i64,
    pub created_at: i64,
    pub updated_at: i64,
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub draft: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub linked_work_item: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub automation_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRecord {
    #[serde(default)]
    pub sidebar_hidden: bool,
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub orchestration_lead_id: Option<String>,
    pub cwd: String,
    pub harness: String,
    pub model: String,
    pub model_settings: Value,
    pub runtime_mode: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider_session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider_account_id: Option<String>,
    pub blocks: Value,
    #[serde(default)]
    pub queued_messages: Vec<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub queue_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_used: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_window: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_prompt: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_cached: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_generated: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_cache_write: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_reasoning: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub worktree_cwd: Option<String>,
    #[serde(default)]
    pub worktree_removed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub linked_work_item: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub automation_id: Option<String>,
    /// Set when the transcript lives in `mono_blocks`; lets `session_get`
    /// repair a client that lost its local Mono roster.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mono_transcript: Option<Value>,
    pub created_at: i64,
    pub updated_at: i64,
}

/// Mirrors the sidebar's notion of a listable session: a transcript that the
/// user has actually said something in.
fn has_user_block(blocks: &Value) -> bool {
    blocks.as_array().is_some_and(|blocks| {
        blocks
            .iter()
            .any(|block| block.get("role").and_then(Value::as_str) == Some("user"))
    })
}

fn has_draft_block(blocks: &Value) -> bool {
    blocks.as_array().is_some_and(|blocks| {
        blocks.iter().any(|block| {
            block.get("role").and_then(Value::as_str) == Some("user")
                && block.get("draft").and_then(Value::as_bool) == Some(true)
        })
    })
}

fn nonempty(value: Option<String>) -> Option<String> {
    value.filter(|value| !value.is_empty())
}

fn optional_json(raw: Option<String>) -> Option<Value> {
    raw.and_then(|value| serde_json::from_str(&value).ok())
}

pub(crate) fn validate_id(value: &str, label: &str) -> AppResult<()> {
    if value.is_empty()
        || !value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err(format!("Invalid {label} id").into());
    }
    Ok(())
}

pub(crate) fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests;
