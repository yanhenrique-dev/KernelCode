use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

use crate::fs::GitInfo;
use crate::session_store::{self, SessionSummary, SessionUpsert};

use super::store::{insert_blocks, migrate_transcript};
use super::util::invalid;

/// Replace only the changed suffix. Anchors prevent a partially loaded client
/// from ever deleting history outside its window. Missing anchors fail closed.
#[cfg(test)]
pub(super) fn upsert_with_mode(
    conn: &Connection,
    session: &SessionUpsert,
    after: Option<&str>,
    from: Option<&str>,
    changed: bool,
    append_only: bool,
) -> rusqlite::Result<SessionSummary> {
    let git = session_store::git_info_for_session(session);
    upsert_with_mode_git(conn, session, after, from, changed, append_only, git)
}

pub(super) fn upsert_with_mode_git(
    conn: &Connection,
    session: &SessionUpsert,
    after: Option<&str>,
    from: Option<&str>,
    changed: bool,
    append_only: bool,
    git: GitInfo,
) -> rusqlite::Result<SessionSummary> {
    migrate_transcript(conn, &session.id)?;
    let tx = conn.unchecked_transaction()?;
    if let Some(expected) = session.expected_updated_at {
        let actual: Option<i64> = tx
            .query_row(
                "SELECT updated_at FROM sessions WHERE id = ?1",
                [&session.id],
                |row| row.get(0),
            )
            .optional()?;
        if actual.is_some_and(|value| value != expected) {
            return Err(invalid(
                "Session changed in another window. Reload it before saving.",
            ));
        }
    }
    let mut header = session.clone();
    header.blocks = json!([]);
    let mut summary = session_store::upsert_session_with_git(&tx, &header, git)?;
    tx.execute(
        "INSERT OR IGNORE INTO mono_transcripts(session_id) VALUES (?1)",
        [&session.id],
    )?;
    if changed {
        // A loaded transcript omits large tool output and the stored rows are
        // about to be replaced; restore from them first.
        let incoming = session
            .blocks
            .as_array()
            .ok_or_else(|| invalid("blocks must be an array"))?;
        let restored: Vec<Value> = incoming
            .iter()
            .map(|block| crate::tool_detail::restore_mono_block(&tx, &session.id, block))
            .collect::<rusqlite::Result<_>>()?;
        let anchor = if append_only {
            tx.query_row(
                "SELECT COALESCE(MAX(seq), 0) FROM mono_blocks WHERE session_id = ?1",
                [&session.id],
                |row| row.get::<_, i64>(0),
            )?
        } else if let Some(id) = after {
            tx.query_row(
                "SELECT seq FROM mono_blocks WHERE session_id = ?1 AND block_id = ?2",
                params![session.id, id],
                |row| row.get::<_, i64>(0),
            )?
        } else if let Some(id) = from {
            tx.query_row(
                "SELECT seq - 1 FROM mono_blocks WHERE session_id = ?1 AND block_id = ?2",
                params![session.id, id],
                |row| row.get::<_, i64>(0),
            )?
        } else {
            0
        };
        tx.execute(
            "DELETE FROM mono_turns WHERE session_id = ?1 AND seq > ?2",
            params![session.id, anchor],
        )?;
        tx.execute(
            "DELETE FROM mono_blocks WHERE session_id = ?1 AND seq > ?2",
            params![session.id, anchor],
        )?;
        insert_blocks(&tx, &session.id, anchor, &restored)?;
        tx.execute(
            "UPDATE sessions SET updated_at = ?2 WHERE id = ?1",
            params![session.id, session_store::now_millis()],
        )?;
        summary.updated_at = tx.query_row(
            "SELECT updated_at FROM sessions WHERE id = ?1",
            [&session.id],
            |row| row.get(0),
        )?;
    }
    let (has_user, draft): (bool, bool) = tx.query_row("SELECT EXISTS(SELECT 1 FROM mono_blocks WHERE session_id = ?1 AND is_user = 1), EXISTS(SELECT 1 FROM mono_blocks WHERE session_id = ?1 AND is_user = 1 AND is_draft = 1)", [&session.id], |row| Ok((row.get(0)?, row.get(1)?)))?;
    tx.execute(
        "UPDATE sessions SET has_user_message = ?2, is_draft = ?3 WHERE id = ?1",
        params![session.id, has_user, draft],
    )?;
    summary.draft = draft;
    tx.commit()?;
    Ok(summary)
}
