//! Notes-only agent listing and reading, scoped to the current project.

use rusqlite::Connection;

use crate::error::AppResult;
use crate::session_store::validate_id;

use super::model::{
    AgentNote, AgentNoteDetail, AGENT_BODY_CHARS, AGENT_LIST_MAX, AGENT_PREVIEW_CHARS,
};
use super::storage::{get_note, list_content};

/// Mirrors the frontend `inProjectScope`: a note without a project belongs to
/// every project; one filed under a different checkout is invisible.
pub fn in_project_scope(source_cwd: Option<&str>, project_cwd: &str) -> bool {
    let Some(source) = source_cwd.map(str::trim).filter(|cwd| !cwd.is_empty()) else {
        return true;
    };
    if project_cwd.trim().is_empty() {
        return true;
    }
    let trimmed = source.trim_end_matches('/');
    if trimmed.is_empty() || trimmed == "~" {
        return true;
    }
    project_key(source) == project_key(project_cwd)
}

fn project_key(path: &str) -> String {
    let expanded = crate::fs::expand_home(path);
    crate::control::comparison_path(&expanded)
        .trim_end_matches('/')
        .to_string()
}

/// Remove markdown images and inline data URIs before any text is returned.
fn without_images(body: &str) -> String {
    let mut out = String::with_capacity(body.len());
    let mut rest = body;
    loop {
        if let Some(at) = rest.find("![") {
            out.push_str(&rest[..at]);
            match rest[at..].find(')') {
                Some(end) => rest = &rest[at + end + 1..],
                None => break,
            }
        } else if let Some(at) = rest.find("data:image/") {
            out.push_str(&rest[..at]);
            let tail = &rest[at..];
            let end = tail
                .find(|ch: char| ch.is_whitespace() || matches!(ch, ')' | '"' | '\''))
                .unwrap_or(tail.len());
            rest = &tail[end..];
        } else {
            out.push_str(rest);
            break;
        }
    }
    out
}

fn preview(body: &str) -> String {
    let text = without_images(body);
    let flat = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut chars = flat.chars();
    let kept: String = chars.by_ref().take(AGENT_PREVIEW_CHARS).collect();
    if chars.next().is_some() {
        format!("{kept}…")
    } else {
        kept
    }
}

fn cap_text(text: &str, max: usize) -> (String, bool) {
    if text.chars().count() <= max {
        return (text.to_string(), false);
    }
    let kept: String = text.chars().take(max).collect();
    (
        format!("{kept}\n\n[Truncated — open the note in KernelCode to read the rest.]"),
        true,
    )
}

/// Fresh SQLite read, scoped to the current project plus projectless notes.
pub fn list_notes_for_agent(
    conn: &Connection,
    project_cwd: &str,
    limit: usize,
    offset: usize,
) -> rusqlite::Result<Vec<AgentNote>> {
    let limit = limit.clamp(1, AGENT_LIST_MAX);
    let notes = list_content(conn, "note")?;
    Ok(notes
        .into_iter()
        .filter(|note| in_project_scope(note.source_cwd.as_deref(), project_cwd))
        .skip(offset)
        .take(limit)
        .map(|note| AgentNote {
            id: note.id,
            slug: note.slug,
            title: note.title,
            preview: preview(&note.body),
            tags: note.tags,
            source_cwd: note.source_cwd,
            updated_at: note.updated_at,
        })
        .collect())
}

/// `None` for a missing or out-of-scope note: the agent cannot probe other
/// projects' ids. The body is capped and never contains image data.
pub fn read_note_for_agent(
    conn: &Connection,
    project_cwd: &str,
    id: &str,
) -> AppResult<Option<AgentNoteDetail>> {
    validate_id(id, "note")?;
    let Some(note) = get_note(conn, id)? else {
        return Ok(None);
    };
    if !in_project_scope(note.source_cwd.as_deref(), project_cwd) {
        return Ok(None);
    }
    let (body, truncated) = cap_text(&without_images(&note.body), AGENT_BODY_CHARS);
    Ok(Some(AgentNoteDetail {
        id: note.id,
        slug: note.slug,
        title: note.title,
        body,
        tags: note.tags,
        source_cwd: note.source_cwd,
        updated_at: note.updated_at,
        truncated,
    }))
}
