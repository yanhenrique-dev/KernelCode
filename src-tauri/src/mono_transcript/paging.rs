use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;

use super::model::MonoPage;
use super::store::is_indexed;

pub(super) const PAGE_TURNS: i64 = 10;

pub(crate) struct IndexedPage {
    pub blocks: Vec<Value>,
    pub before: Option<i64>,
    pub first_block_id: Option<String>,
}

/// First page plus its cursor, used by `session_get` when the client lost its
/// local Mono roster. `None` means this session is not indexed.
pub(crate) fn indexed_page(conn: &Connection, id: &str) -> rusqlite::Result<Option<IndexedPage>> {
    if !is_indexed(conn, id)? {
        return Ok(None);
    }
    let page = page(conn, id, None, None)?;
    let first_block_id = page
        .blocks
        .first()
        .and_then(|block| block["id"].as_str())
        .map(str::to_string);
    Ok(Some(IndexedPage {
        blocks: page.blocks,
        before: page.before,
        first_block_id,
    }))
}

pub(super) fn page(
    conn: &Connection,
    id: &str,
    before: Option<i64>,
    around: Option<&str>,
) -> rusqlite::Result<MonoPage> {
    let end = if let Some(block) = around {
        let seq: i64 = conn.query_row(
            "SELECT seq FROM mono_blocks WHERE session_id = ?1 AND block_id = ?2",
            params![id, block],
            |row| row.get(0),
        )?;
        conn.query_row(
            "SELECT seq FROM mono_turns WHERE session_id = ?1 AND seq > ?2 ORDER BY seq LIMIT 1",
            params![id, seq],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or(i64::MAX)
    } else {
        before.unwrap_or(i64::MAX)
    };
    let mut statement = conn.prepare(
        "SELECT seq FROM mono_turns WHERE session_id = ?1 AND seq < ?2 ORDER BY seq DESC LIMIT ?3",
    )?;
    let starts = statement
        .query_map(params![id, end, PAGE_TURNS + 1], |row| row.get::<_, i64>(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let start = starts
        .iter()
        .take(PAGE_TURNS as usize)
        .next_back()
        .copied()
        .unwrap_or(end);
    let mut statement = conn.prepare("SELECT block_json FROM mono_blocks WHERE session_id = ?1 AND seq >= ?2 AND seq < ?3 ORDER BY seq")?;
    let blocks = statement
        .query_map(params![id, start, end], |row| {
            let raw: String = row.get(0)?;
            serde_json::from_str(&raw).map_err(|e| {
                rusqlite::Error::FromSqlConversionFailure(
                    0,
                    rusqlite::types::Type::Text,
                    Box::new(e),
                )
            })
        })?
        .collect::<rusqlite::Result<Vec<Value>>>()?;
    let has_newer = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM mono_blocks WHERE session_id = ?1 AND seq >= ?2)",
        params![id, end],
        |row| row.get(0),
    )?;
    Ok(MonoPage {
        blocks,
        before: (starts.len() > PAGE_TURNS as usize).then_some(start),
        has_newer,
    })
}
