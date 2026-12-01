use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

use crate::session_store;

use super::text::search_text;
use super::util::invalid;

pub(crate) fn ensure_tables(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS mono_transcripts (
           session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE
         );
         CREATE TABLE IF NOT EXISTS mono_turns (
           session_id TEXT NOT NULL REFERENCES mono_transcripts(session_id) ON DELETE CASCADE,
           seq INTEGER NOT NULL,
           PRIMARY KEY (session_id, seq)
         );
         CREATE TABLE IF NOT EXISTS mono_blocks (
           session_id TEXT NOT NULL REFERENCES mono_transcripts(session_id) ON DELETE CASCADE,
           seq INTEGER NOT NULL,
           block_id TEXT NOT NULL,
           block_json TEXT NOT NULL,
           search_text TEXT NOT NULL,
           is_user INTEGER NOT NULL,
           is_draft INTEGER NOT NULL,
           PRIMARY KEY (session_id, seq),
           UNIQUE (session_id, block_id)
         );
         CREATE INDEX IF NOT EXISTS mono_blocks_user ON mono_blocks(session_id, is_user, is_draft);",
    )
}

pub(crate) fn is_indexed(conn: &Connection, id: &str) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM mono_transcripts WHERE session_id = ?1)",
        [id],
        |row| row.get(0),
    )
}

pub(crate) fn matching_blocks(
    conn: &Connection,
    id: &str,
    needle: &str,
    limit: usize,
) -> rusqlite::Result<Value> {
    let mut statement = conn.prepare("SELECT block_json FROM mono_blocks WHERE session_id = ?1 AND instr(search_text, ?2) > 0 ORDER BY seq LIMIT ?3")?;
    let blocks = statement
        .query_map(params![id, needle, limit as i64], |row| {
            let raw: String = row.get(0)?;
            serde_json::from_str::<Value>(&raw).map_err(|e| invalid(&e.to_string()))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(json!(blocks))
}

pub(crate) fn generated_image_paths(conn: &Connection, id: &str) -> rusqlite::Result<Vec<String>> {
    let mut statement = conn.prepare("SELECT json_extract(block_json, '$.image.path') FROM mono_blocks WHERE session_id = ?1 AND json_extract(block_json, '$.role') = 'image' AND json_type(block_json, '$.image.path') = 'text'")?;
    let paths = statement
        .query_map([id], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(paths)
}

/// A legacy Mono is converted once, transactionally, the first time it opens.
/// No ordinary session is visited by this migration.
pub(crate) fn migrate_transcript(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    if is_indexed(conn, id)? {
        return Ok(());
    }
    let Some(record) = session_store::get_session(conn, id)? else {
        return Ok(());
    };
    let tx = conn.unchecked_transaction()?;
    tx.execute("INSERT INTO mono_transcripts(session_id) VALUES (?1)", [id])?;
    insert_blocks(
        &tx,
        id,
        0,
        record
            .blocks
            .as_array()
            .ok_or_else(|| invalid("Invalid transcript"))?,
    )?;
    tx.execute("UPDATE sessions SET blocks_json = '[]' WHERE id = ?1", [id])?;
    tx.commit()
}

pub(super) fn insert_blocks(
    conn: &Connection,
    id: &str,
    after: i64,
    blocks: &[Value],
) -> rusqlite::Result<()> {
    let mut block_insert = conn.prepare("INSERT INTO mono_blocks(session_id, seq, block_id, block_json, search_text, is_user, is_draft) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")?;
    let mut turn_insert =
        conn.prepare("INSERT INTO mono_turns(session_id, seq) VALUES (?1, ?2)")?;
    // A handoff occupies its own turn, including when a suffix is edited.
    let mut after_handoff = conn.query_row("SELECT json_extract(block_json, '$.role') = 'handoff' FROM mono_blocks WHERE session_id = ?1 AND seq = ?2", params![id, after], |row| row.get::<_, bool>(0)).optional()?.unwrap_or(false);
    for (index, block) in blocks.iter().enumerate() {
        let cleaned = crate::artifacts::retain_existing_cards(conn, block)?;
        let block = cleaned.as_ref();
        let seq = after + index as i64 + 1;
        let block_id = block["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or_else(|| invalid("Block needs an id"))?;
        let role = block["role"].as_str().unwrap_or("");
        let user = role == "user";
        let internal = block["internal"].as_bool().unwrap_or(false);
        if seq == 1
            || after_handoff
            || (!internal && matches!(role, "user" | "handoff"))
            || block.get("monoHabit").is_some()
        {
            turn_insert.execute(params![id, seq])?;
        }
        after_handoff = role == "handoff";
        block_insert.execute(params![
            id,
            seq,
            block_id,
            block.to_string(),
            search_text(block),
            user,
            user && block["draft"].as_bool().unwrap_or(false)
        ])?;
    }
    Ok(())
}
