//! Mono-only transcripts. Ordinary sessions continue to use blocks_json.
//! Turn boundaries have their own index, so opening a chat never scans old blocks.
mod model;
mod paging;
mod store;
mod text;
mod upsert;
mod util;

#[cfg(test)]
mod tests;

use rusqlite::params;
use serde_json::json;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::session_store::{self, SessionStore, SessionSummary, SessionUpsert};

pub(crate) use self::model::{MonoPage, MonoRecord, MonoTranscript};
pub(crate) use self::paging::indexed_page;
pub(crate) use self::store::{
    ensure_tables, generated_image_paths, is_indexed, matching_blocks, migrate_transcript,
};
pub(crate) use self::text::session_search_text;

use self::paging::page;
use self::upsert::upsert_with_mode_git;

#[tauri::command(async)]
pub fn mono_session_get(
    store: State<'_, SessionStore>,
    session_id: String,
) -> AppResult<Option<MonoRecord>> {
    session_store::validate_id(&session_id, "session")?;
    let conn = store.lock_conn()?;
    migrate_transcript(&conn, &session_id).map_err(|e| e.to_string())?;
    let Some(mut session) =
        session_store::get_session_metadata(&conn, &session_id).map_err(|e| e.to_string())?
    else {
        return Ok(None);
    };
    let page = page(&conn, &session_id, None, None).map_err(|e| e.to_string())?;
    let first_block_id = page
        .blocks
        .first()
        .and_then(|block| block["id"].as_str())
        .map(str::to_string);
    session.blocks = json!(page.blocks);
    Ok(Some(MonoRecord {
        session,
        mono_transcript: MonoTranscript {
            before: page.before,
            first_block_id,
        },
    }))
}

#[tauri::command(async)]
pub fn mono_session_page(
    store: State<'_, SessionStore>,
    session_id: String,
    before: Option<i64>,
    before_block_id: Option<String>,
    around_block_id: Option<String>,
) -> AppResult<MonoPage> {
    session_store::validate_id(&session_id, "session")?;
    let conn = store.lock_conn()?;
    migrate_transcript(&conn, &session_id).map_err(|e| e.to_string())?;
    let before = if let Some(block) = before_block_id {
        Some(
            conn.query_row(
                "SELECT seq FROM mono_blocks WHERE session_id = ?1 AND block_id = ?2",
                params![session_id, block],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?,
        )
    } else {
        before
    };
    page(&conn, &session_id, before, around_block_id.as_deref())
        .map_err(|e| AppError::from(e.to_string()))
}

#[tauri::command(async)]
pub fn mono_session_find(
    store: State<'_, SessionStore>,
    session_id: String,
    query: String,
) -> AppResult<Vec<String>> {
    session_store::validate_id(&session_id, "session")?;
    let conn = store.lock_conn()?;
    let mut statement = conn.prepare("SELECT block_id FROM mono_blocks WHERE session_id = ?1 AND instr(search_text, ?2) > 0 ORDER BY seq LIMIT 1000").map_err(|e| e.to_string())?;
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }
    let ids = statement
        .query_map(params![session_id, needle], |row| row.get(0))
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())?;
    Ok(ids)
}

#[tauri::command(async)]
pub fn mono_session_upsert(
    store: State<'_, SessionStore>,
    session: SessionUpsert,
    after_block_id: Option<String>,
    from_block_id: Option<String>,
    blocks_changed: bool,
    append_only: bool,
) -> AppResult<SessionSummary> {
    session_store::validate_id(&session.id, "session")?;
    for id in [
        &session.provider_session_id,
        &session.provider_account_id,
        &session.automation_id,
    ]
    .into_iter()
    .flatten()
    {
        session_store::validate_id(id, "provider")?;
    }
    if session.cwd.trim().is_empty()
        || !session.model_settings.is_object()
        || !session.blocks.is_array()
    {
        return Err("Invalid Mono session".into());
    }
    let git = session_store::git_info_for_session(&session);
    let conn = store.lock_conn()?;
    upsert_with_mode_git(
        &conn,
        &session,
        after_block_id.as_deref(),
        from_block_id.as_deref(),
        blocks_changed,
        append_only,
        git,
    )
    .map_err(|e| AppError::from(e.to_string()))
}
