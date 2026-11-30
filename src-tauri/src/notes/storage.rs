//! SQLite persistence for notes and artifacts.

use rusqlite::{params, Connection, OptionalExtension};

use crate::session_store::now_millis;

use super::model::{Note, NoteUpsert};
use super::slug::{is_placeholder_title, normalize_tags, normalize_title, unique_slug};

pub fn ensure_notes_table(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS notes (
           id TEXT PRIMARY KEY,
           slug TEXT NOT NULL UNIQUE,
           title TEXT NOT NULL,
           body TEXT NOT NULL DEFAULT '',
           tags_json TEXT NOT NULL DEFAULT '[]',
           source_session_id TEXT,
           source_cwd TEXT,
           slug_pending INTEGER NOT NULL DEFAULT 0,
           created_at INTEGER NOT NULL,
           updated_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS notes_updated_idx
           ON notes (updated_at DESC, id);",
    )?;
    let tags_present: i64 = conn.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name = 'tags_json'",
        [],
        |row| row.get(0),
    )?;
    if tags_present == 0 {
        conn.execute(
            "ALTER TABLE notes ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]'",
            [],
        )?;
    }
    let pending_present: i64 = conn.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name = 'slug_pending'",
        [],
        |row| row.get(0),
    )?;
    if pending_present == 0 {
        // Existing slugs may already be referenced, so every existing row
        // starts established (0) whatever its slug looks like.
        conn.execute(
            "ALTER TABLE notes ADD COLUMN slug_pending INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    let kind_present: i64 = conn.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name = 'content_kind'",
        [],
        |row| row.get(0),
    )?;
    if kind_present == 0 {
        conn.execute(
            "ALTER TABLE notes ADD COLUMN content_kind TEXT NOT NULL DEFAULT 'note'",
            [],
        )?;
    }
    let artifact_kind_present: i64 = conn.query_row(
        "SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name = 'artifact_kind'",
        [],
        |row| row.get(0),
    )?;
    if artifact_kind_present == 0 {
        conn.execute("ALTER TABLE notes ADD COLUMN artifact_kind TEXT", [])?;
    }
    Ok(())
}

pub(super) fn list_notes(conn: &Connection) -> rusqlite::Result<Vec<Note>> {
    list_content(conn, "note")
}

pub(super) fn list_content(conn: &Connection, kind: &str) -> rusqlite::Result<Vec<Note>> {
    let mut stmt = conn.prepare(
        "SELECT id, slug, title, body, source_session_id, source_cwd, tags_json,
                created_at, updated_at, slug_pending
         FROM notes
         WHERE content_kind = ?1
         ORDER BY updated_at DESC, id ASC",
    )?;
    let rows = stmt.query_map(params![kind], read_note)?;
    rows.collect()
}

pub(super) fn get_note(conn: &Connection, id: &str) -> rusqlite::Result<Option<Note>> {
    get_content(conn, id, "note")
}

pub(super) fn get_content(
    conn: &Connection,
    id: &str,
    kind: &str,
) -> rusqlite::Result<Option<Note>> {
    conn.query_row(
        "SELECT id, slug, title, body, source_session_id, source_cwd, tags_json,
                created_at, updated_at, slug_pending
         FROM notes
         WHERE id = ?1 AND content_kind = ?2",
        params![id, kind],
        read_note,
    )
    .optional()
}

#[cfg(test)]
pub(super) fn upsert_note(conn: &Connection, note: &NoteUpsert) -> rusqlite::Result<Note> {
    upsert_content(conn, note, "note", None)
}

pub(crate) fn upsert_content(
    conn: &Connection,
    note: &NoteUpsert,
    kind: &str,
    artifact_kind: Option<&str>,
) -> rusqlite::Result<Note> {
    let existing_kind: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT content_kind, artifact_kind FROM notes WHERE id = ?1",
            params![note.id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;
    if existing_kind
        .as_ref()
        .is_some_and(|(category, subtype)| category != kind || subtype.as_deref() != artifact_kind)
    {
        return Err(rusqlite::Error::InvalidParameterName(
            "Content belongs to a different kind".into(),
        ));
    }
    let title = normalize_title(&note.title);
    let body = note.body.replace("\r\n", "\n").replace('\r', "\n");
    let tags = normalize_tags(&note.tags);
    let tags_json = serde_json::to_string(&tags)
        .map_err(|error| rusqlite::Error::ToSqlConversionFailure(Box::new(error)))?;
    let source_session_id = note
        .source_session_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let source_cwd = note
        .source_cwd
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let now = now_millis();

    if let Some(existing) = get_content(conn, &note.id, kind)? {
        let project_cwd = source_cwd.map(str::to_string).or(existing.source_cwd);
        // Project changes keep the note in its current position in the list.
        let updated_at =
            if title == existing.title && body == existing.body && tags == existing.tags {
                existing.updated_at
            } else {
                now
            };
        // A pending slug is replaced once, by the first finalizing save with
        // a real title; every other slug stays put so @note/ references keep
        // working. Nothing here sets pending back on.
        let (slug, slug_pending) =
            if note.finalize_slug && existing.slug_pending && !is_placeholder_title(&title) {
                (unique_slug(conn, &title)?, false)
            } else {
                (existing.slug, existing.slug_pending)
            };
        conn.execute(
            "UPDATE notes
             SET title = ?1, body = ?2, tags_json = ?3, updated_at = ?4,
                 source_cwd = ?6, slug = ?7, slug_pending = ?8
             WHERE id = ?5",
            params![
                title,
                body,
                tags_json,
                updated_at,
                note.id,
                project_cwd,
                slug,
                slug_pending
            ],
        )?;
        Ok(Note {
            id: note.id.clone(),
            slug,
            title,
            body,
            tags,
            source_session_id: existing.source_session_id,
            source_cwd: project_cwd,
            slug_pending,
            created_at: existing.created_at,
            updated_at,
        })
    } else {
        // Decided before normalization: a blank title gets a generated slug,
        // while an explicit "Untitled" or "Untitled 2" owns the slug it gets.
        let slug_pending = note.title.trim().is_empty();
        let slug = unique_slug(conn, &title)?;
        conn.execute(
            "INSERT INTO notes (
               id, slug, title, body, source_session_id, source_cwd, tags_json,
               created_at, updated_at, slug_pending, content_kind, artifact_kind
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                note.id,
                slug,
                title,
                body,
                source_session_id,
                source_cwd,
                tags_json,
                now,
                now,
                slug_pending,
                kind,
                artifact_kind
            ],
        )?;
        Ok(Note {
            id: note.id.clone(),
            slug,
            title,
            body,
            tags,
            source_session_id: source_session_id.map(str::to_string),
            source_cwd: source_cwd.map(str::to_string),
            slug_pending,
            created_at: now,
            updated_at: now,
        })
    }
}

pub(super) fn delete_note(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute(
        "DELETE FROM notes WHERE id = ?1 AND content_kind = 'note'",
        params![id],
    )?;
    Ok(())
}

fn read_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
    let tags_json: String = row.get(6)?;
    let tags = serde_json::from_str::<Vec<String>>(&tags_json).unwrap_or_default();
    Ok(Note {
        id: row.get(0)?,
        slug: row.get(1)?,
        title: row.get(2)?,
        body: row.get(3)?,
        tags,
        source_session_id: row.get(4)?,
        source_cwd: row.get(5)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
        slug_pending: row.get(9)?,
    })
}
