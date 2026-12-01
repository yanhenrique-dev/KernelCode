use rusqlite::hooks::{AuthAction, AuthContext, Authorization};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use super::paging::{indexed_page, page, PAGE_TURNS};
use super::store::migrate_transcript;
use super::upsert::upsert_with_mode;
use crate::session_store::{self, SessionStore, SessionSummary, SessionUpsert};

fn upsert(
    conn: &Connection,
    session: &SessionUpsert,
    after: Option<&str>,
    from: Option<&str>,
    changed: bool,
) -> rusqlite::Result<SessionSummary> {
    upsert_with_mode(conn, session, after, from, changed, false)
}

fn sample(id: &str, turns: usize) -> SessionUpsert {
    let blocks: Vec<Value> = (0..turns)
        .flat_map(|i| {
            [
                json!({"id":format!("u{i}"), "role":"user", "text":format!("Question {i}")}),
                json!({"id":format!("a{i}"), "role":"assistant", "text":format!("Answer {i}")}),
            ]
        })
        .collect();
    serde_json::from_value(json!({"id":id, "cwd":"/tmp", "harness":"opencode", "model":"model", "modelSettings":{}, "runtimeMode":"default", "title":"Mono", "blocks":blocks})).unwrap()
}

#[test]
fn indexed_page_exposes_history_when_the_client_roster_is_gone() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    upsert(&conn, &sample("orphan-mono", 2), None, None, true).unwrap();

    let page = indexed_page(&conn, "orphan-mono").unwrap().unwrap();

    assert_eq!(page.blocks.len(), 4);
    assert_eq!(page.first_block_id.as_deref(), Some("u0"));
    assert!(indexed_page(&conn, "ordinary").unwrap().is_none());
}

#[test]
fn saving_a_loaded_mono_transcript_keeps_its_omitted_tool_output() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let output = "line\n".repeat(1_000);
    let mut session = sample("mono-tool", 0);
    session.blocks = json!([
        {"id":"u0","role":"user","text":"run"},
        {"id":"t0","role":"tool","text":"npm test",
         "tool":{"kind":"execute","status":"completed","detail":output}}
    ]);
    upsert(&conn, &session, None, None, true).unwrap();

    let mut loaded = json!(indexed_page(&conn, "mono-tool").unwrap().unwrap().blocks);
    crate::tool_detail::omit_large_details(&mut loaded);
    assert!(loaded[1]["tool"].get("detail").is_none());
    loaded
        .as_array_mut()
        .unwrap()
        .push(json!({"id":"a0","role":"assistant","text":"done"}));
    session.blocks = loaded;
    upsert(&conn, &session, None, None, true).unwrap();

    let history = page(&conn, "mono-tool", None, None).unwrap();
    let tool = history
        .blocks
        .iter()
        .find(|block| block["id"] == "t0")
        .unwrap();
    assert_eq!(tool["tool"]["detail"], output);
    assert!(tool["tool"].get("detailOmitted").is_none());
    assert_eq!(
        crate::tool_detail::stored_detail(&conn, "mono-tool", "t0", None).unwrap(),
        Some(output)
    );
}

#[test]
fn pending_messages_survive_header_only_writes_and_clear_after_delivery() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mut session = sample("queued-mono", 25);
    upsert(&conn, &session, None, None, true).unwrap();
    session.blocks = json!([]);
    session.queued_messages = vec![json!({"id":"pending", "text":"Follow up", "attachments":[]})];
    session.queue_status = Some("active".into());
    upsert(&conn, &session, None, None, false).unwrap();
    let stored = session_store::get_session_metadata(&conn, "queued-mono")
        .unwrap()
        .unwrap();
    assert_eq!(stored.queued_messages, session.queued_messages);
    assert_eq!(stored.queue_status.as_deref(), Some("active"));
    let history = page(&conn, "queued-mono", None, None).unwrap();
    assert_eq!(history.blocks.len(), PAGE_TURNS as usize * 2);

    session.queued_messages.clear();
    session.queue_status = None;
    upsert(&conn, &session, None, None, false).unwrap();
    let stored = session_store::get_session_metadata(&conn, "queued-mono")
        .unwrap()
        .unwrap();
    assert!(stored.queued_messages.is_empty());
    assert_eq!(
        page(&conn, "queued-mono", None, None).unwrap().blocks,
        history.blocks
    );
}

#[test]
fn migrates_only_the_requested_mono_and_pages_ten_complete_turns() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mono = sample("mono", 25);
    let normal = sample("normal", 25);
    session_store::upsert_session(&conn, &mono).unwrap();
    session_store::upsert_session(&conn, &normal).unwrap();
    migrate_transcript(&conn, "mono").unwrap();
    let latest = page(&conn, "mono", None, None).unwrap();
    assert_eq!(latest.blocks.len(), 20);
    assert_eq!(latest.blocks[0]["id"], "u15");
    let earlier = page(&conn, "mono", latest.before, None).unwrap();
    assert_eq!(earlier.blocks[0]["id"], "u5");
    assert_eq!(earlier.blocks.last().unwrap()["id"], "a14");
    let oldest = page(&conn, "mono", earlier.before, None).unwrap();
    assert_eq!(oldest.blocks.len(), 10);
    assert_eq!(oldest.before, None);
    assert!(oldest.has_newer);
    let jump = page(&conn, "mono", None, Some("a3")).unwrap();
    assert_eq!(jump.blocks.last().unwrap()["id"], "a3");
    assert_eq!(
        session_store::get_session(&conn, "normal")
            .unwrap()
            .unwrap()
            .blocks,
        normal.blocks
    );
    assert_eq!(
        session_store::get_session(&conn, "mono")
            .unwrap()
            .unwrap()
            .blocks,
        json!([])
    );
}

#[test]
fn cold_page_reads_are_bounded_and_never_read_the_legacy_blob() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    upsert(&conn, &sample("mono", 10_000), None, None, true).unwrap();
    conn.authorizer(Some(|ctx: AuthContext<'_>| match ctx.action {
        AuthAction::Read {
            table_name: "sessions",
            column_name: "blocks_json",
        } => Authorization::Deny,
        _ => Authorization::Allow,
    }))
    .unwrap();
    let steps = Arc::new(AtomicUsize::new(0));
    let count = steps.clone();
    conn.progress_handler(
        1,
        Some(move || {
            count.fetch_add(1, Ordering::Relaxed);
            false
        }),
    )
    .unwrap();
    migrate_transcript(&conn, "mono").unwrap();
    assert!(session_store::get_session_metadata(&conn, "mono")
        .unwrap()
        .is_some());
    assert_eq!(page(&conn, "mono", None, None).unwrap().blocks.len(), 20);
    assert!(
        steps.load(Ordering::Relaxed) < 2_000,
        "Opening must not scan old messages"
    );
}

#[test]
fn suffix_edits_appends_and_rewinds_preserve_unloaded_history() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mut session = sample("mono", 25);
    upsert(&conn, &session, None, None, true).unwrap();
    session.blocks = json!([{ "id":"a24", "role":"assistant", "text":"Edited" }, {"id":"u25", "role":"user", "text":"Next"}]);
    upsert(&conn, &session, Some("u24"), None, true).unwrap();
    assert_eq!(
        page(&conn, "mono", None, Some("a0")).unwrap().blocks[1]["text"],
        "Answer 0"
    );
    assert_eq!(
        page(&conn, "mono", None, None)
            .unwrap()
            .blocks
            .last()
            .unwrap()["id"],
        "u25"
    );
    session.blocks = json!([]);
    upsert(&conn, &session, Some("a24"), None, true).unwrap();
    assert_eq!(
        page(&conn, "mono", None, None)
            .unwrap()
            .blocks
            .last()
            .unwrap()["text"],
        "Edited"
    );
    session.blocks = json!([{ "id":"u15", "role":"user", "text":"Replaced loaded tail" }]);
    upsert(&conn, &session, None, Some("u15"), true).unwrap();
    let total: i64 = conn
        .query_row(
            "SELECT count(*) FROM mono_blocks WHERE session_id = 'mono'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(total, 31);
    session.title = "Metadata only".into();
    session.blocks = json!([]);
    upsert(&conn, &session, None, None, false).unwrap();
    assert_eq!(
        conn.query_row("SELECT count(*) FROM mono_blocks", [], |row| row
            .get::<_, i64>(0))
            .unwrap(),
        total
    );
}

#[test]
fn failed_anchors_roll_back_and_reset_cascades_all_history() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mut session = sample("mono", 12);
    upsert(&conn, &session, None, None, true).unwrap();
    session.title = "Should roll back".into();
    assert!(upsert(&conn, &session, Some("missing"), None, true).is_err());
    assert_eq!(
        session_store::get_session_metadata(&conn, "mono")
            .unwrap()
            .unwrap()
            .title,
        "Mono"
    );
    conn.execute("DELETE FROM sessions WHERE id = 'mono'", [])
        .unwrap();
    assert_eq!(
        conn.query_row("SELECT count(*) FROM mono_blocks", [], |row| row
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        conn.query_row("SELECT count(*) FROM mono_turns", [], |row| row
            .get::<_, i64>(0))
            .unwrap(),
        0
    );
}

#[test]
fn appending_after_deleting_a_loaded_window_preserves_the_archive() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mut session = sample("mono", 20);
    upsert(&conn, &session, None, None, true).unwrap();
    session.blocks = json!([]);
    upsert(&conn, &session, None, Some("u10"), true).unwrap();
    session.blocks = json!([{ "id":"fresh", "role":"user", "text":"Fresh" }]);
    upsert_with_mode(&conn, &session, None, None, true, true).unwrap();
    assert_eq!(
        page(&conn, "mono", None, Some("a0")).unwrap().blocks[1]["text"],
        "Answer 0"
    );
    assert_eq!(
        conn.query_row("SELECT count(*) FROM mono_blocks", [], |row| row
            .get::<_, i64>(0))
            .unwrap(),
        21
    );
}
