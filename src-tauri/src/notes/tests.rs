//! Behavior pins for the notes module.

use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};

use crate::session_store::SessionStore;

use super::assets::{note_image_names, validate_note_asset_path};
use super::model::AGENT_PREVIEW_CHARS;
use super::slug::{is_placeholder_title, slugify};
use super::storage::{delete_note, get_content, get_note, list_content, list_notes, upsert_note};
use super::*;

fn upsert(store: &SessionStore, id: &str, title: &str, body: &str) -> Note {
    let conn = store.lock_conn().unwrap();
    upsert_note(
        &conn,
        &NoteUpsert {
            id: id.into(),
            title: title.into(),
            body: body.into(),
            tags: Vec::new(),
            source_session_id: None,
            source_cwd: None,
            finalize_slug: true,
        },
    )
    .unwrap()
}

#[test]
fn migrate_creates_notes_table() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let table: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'notes'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(table, 1);
    let version: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 13",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(version, 1);
}

#[test]
fn artifacts_stay_out_of_notes_and_cannot_be_reclassified() {
    let store = SessionStore::open_in_memory().unwrap();
    upsert(&store, "note-1", "Personal note", "Keep this in Notes");
    let conn = store.lock_conn().unwrap();
    let input = NoteUpsert {
        id: "doc-1".into(),
        title: "PR report".into(),
        body: "# Report\n\nDetailed review".into(),
        tags: Vec::new(),
        source_session_id: Some("mono-1".into()),
        source_cwd: None,
        finalize_slug: false,
    };
    upsert_content(&conn, &input, "artifact", Some("document")).unwrap();
    assert_eq!(list_notes(&conn).unwrap().len(), 1);
    assert_eq!(list_notes(&conn).unwrap()[0].id, "note-1");
    assert!(get_note(&conn, "doc-1").unwrap().is_none());
    assert!(get_content(&conn, "note-1", "artifact").unwrap().is_none());
    assert_eq!(list_content(&conn, "artifact").unwrap()[0].id, "doc-1");
    assert!(upsert_content(&conn, &input, "artifact", Some("code")).is_err());
    assert!(upsert_note(&conn, &input).is_err());
    assert!(upsert_content(
        &conn,
        &NoteUpsert {
            id: "note-1".into(),
            ..input.clone()
        },
        "artifact",
        Some("document"),
    )
    .is_err());
    delete_note(&conn, "doc-1").unwrap();
    assert!(get_content(&conn, "doc-1", "artifact").unwrap().is_some());
    upsert_content(
        &conn,
        &NoteUpsert {
            body: "Revised report".into(),
            ..input
        },
        "artifact",
        Some("document"),
    )
    .unwrap();
    assert_eq!(
        get_content(&conn, "doc-1", "artifact")
            .unwrap()
            .unwrap()
            .body,
        "Revised report"
    );
}

#[test]
fn content_kind_migration_keeps_existing_rows_as_notes() {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch(
        "CREATE TABLE notes (
           id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
           body TEXT NOT NULL DEFAULT '', source_session_id TEXT, source_cwd TEXT,
           created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
         );
         INSERT INTO notes VALUES ('old', 'personal', 'Personal', 'Kept', NULL, NULL, 1, 2);",
    )
    .unwrap();
    ensure_notes_table(&conn).unwrap();
    ensure_notes_table(&conn).unwrap();
    assert_eq!(list_notes(&conn).unwrap()[0].body, "Kept");
    assert!(list_content(&conn, "artifact").unwrap().is_empty());
}

#[test]
fn ensure_table_adds_tags_to_an_existing_notes_database() {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch(
        "CREATE TABLE notes (
           id TEXT PRIMARY KEY,
           slug TEXT NOT NULL UNIQUE,
           title TEXT NOT NULL,
           body TEXT NOT NULL DEFAULT '',
           source_session_id TEXT,
           source_cwd TEXT,
           created_at INTEGER NOT NULL,
           updated_at INTEGER NOT NULL
         );
         INSERT INTO notes (id, slug, title, body, source_cwd, created_at, updated_at)
           VALUES ('old', 'untitled', 'Untitled', 'kept', '/repo', 1, 2);",
    )
    .unwrap();

    ensure_notes_table(&conn).unwrap();
    ensure_notes_table(&conn).unwrap();

    let tags_column: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM pragma_table_info('notes') WHERE name = 'tags_json'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(tags_column, 1);
    let note = get_note(&conn, "old").unwrap().unwrap();
    assert_eq!(note.slug, "untitled");
    assert_eq!(note.title, "Untitled");
    assert_eq!(note.body, "kept");
    assert_eq!(note.source_cwd.as_deref(), Some("/repo"));
    assert!(note.tags.is_empty());
    assert!(!note.slug_pending);
    assert_eq!((note.created_at, note.updated_at), (1, 2));
}

#[test]
fn insert_update_and_list_newest_first() {
    let store = SessionStore::open_in_memory().unwrap();
    let first = upsert(&store, "n1", "Alpha", "one");
    std::thread::sleep(std::time::Duration::from_millis(5));
    let second = upsert(&store, "n2", "Beta", "two");
    assert_eq!(first.slug, "alpha");
    assert_eq!(second.slug, "beta");

    let conn = store.lock_conn().unwrap();
    let listed = list_notes(&conn).unwrap();
    assert_eq!(
        listed
            .iter()
            .map(|note| note.id.as_str())
            .collect::<Vec<_>>(),
        vec!["n2", "n1"]
    );

    std::thread::sleep(std::time::Duration::from_millis(5));
    let updated = upsert_note(
        &conn,
        &NoteUpsert {
            id: "n1".into(),
            title: "Alpha renamed".into(),
            body: "changed".into(),
            tags: vec!["Ideas".into(), "project docs".into(), "ideas".into()],
            source_session_id: Some("sess-1".into()),
            source_cwd: Some("/tmp/a".into()),
            finalize_slug: false,
        },
    )
    .unwrap();
    assert_eq!(updated.slug, "alpha");
    assert_eq!(updated.title, "Alpha renamed");
    assert_eq!(updated.body, "changed");
    assert_eq!(updated.tags, vec!["ideas", "project-docs"]);
    assert_eq!(updated.created_at, first.created_at);
    assert!(updated.updated_at > first.updated_at);
    // Keep the source session when changing the note's project.
    assert_eq!(updated.source_session_id, None);
    assert_eq!(updated.source_cwd.as_deref(), Some("/tmp/a"));
    assert_eq!(
        get_note(&conn, "n1")
            .unwrap()
            .unwrap()
            .source_cwd
            .as_deref(),
        Some("/tmp/a")
    );

    drop(conn);
    let edited = upsert(&store, "n1", "Alpha renamed", "another edit");
    assert_eq!(edited.source_cwd.as_deref(), Some("/tmp/a"));
}

#[test]
fn changing_only_project_preserves_note_order() {
    let store = SessionStore::open_in_memory().unwrap();
    let conn = store.lock_conn().unwrap();
    let mut input = NoteUpsert {
        id: "older".into(),
        title: "Plan".into(),
        body: "Keep this text.".into(),
        tags: vec!["ideas".into()],
        source_session_id: Some("original-session".into()),
        source_cwd: Some("/work/Edefyn".into()),
        finalize_slug: false,
    };
    let original = upsert_note(&conn, &input).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));
    upsert_note(
        &conn,
        &NoteUpsert {
            id: "newer".into(),
            title: "Newer note".into(),
            body: "Another note.".into(),
            tags: vec![],
            source_session_id: None,
            source_cwd: None,
            finalize_slug: true,
        },
    )
    .unwrap();
    std::thread::sleep(std::time::Duration::from_millis(5));

    input.source_cwd = Some("/work/portognjeeen".into());
    let moved = upsert_note(&conn, &input).unwrap();
    assert_eq!(moved.updated_at, original.updated_at);
    assert_eq!(moved.source_cwd.as_deref(), Some("/work/portognjeeen"));
    assert_eq!(moved.source_session_id, original.source_session_id);
    assert_eq!(moved.slug, original.slug);
    assert_eq!(moved.created_at, original.created_at);

    let listed = list_notes(&conn).unwrap();
    assert_eq!(listed[0].id, "newer");
    assert_eq!(listed[1].id, "older");
    assert_eq!(listed[1].updated_at, original.updated_at);
    assert_eq!(listed[1].source_cwd, moved.source_cwd);

    input.title = "Updated plan".into();
    input.source_cwd = Some("/work/Edefyn".into());
    let edited = upsert_note(&conn, &input).unwrap();
    assert!(edited.updated_at > original.updated_at);
    assert_eq!(list_notes(&conn).unwrap()[0].id, "older");
}

#[test]
fn slug_collisions_get_a_numeric_suffix() {
    let store = SessionStore::open_in_memory().unwrap();
    let first = upsert(&store, "n1", "Auth approach", "a");
    let second = upsert(&store, "n2", "Auth approach", "b");
    assert_eq!(first.slug, "auth-approach");
    assert_eq!(second.slug, "auth-approach-2");
}

fn save(store: &SessionStore, id: &str, title: &str, finalize_slug: bool) -> Note {
    let conn = store.lock_conn().unwrap();
    upsert_note(
        &conn,
        &NoteUpsert {
            id: id.into(),
            title: title.into(),
            body: String::new(),
            tags: Vec::new(),
            source_session_id: None,
            source_cwd: None,
            finalize_slug,
        },
    )
    .unwrap()
}

#[test]
fn only_a_blank_title_creates_a_pending_slug() {
    let store = SessionStore::open_in_memory().unwrap();
    let blank = save(&store, "blank", "  ", false);
    assert_eq!(
        (blank.title.as_str(), blank.slug.as_str()),
        ("Untitled", "untitled")
    );
    assert!(blank.slug_pending);
    for (id, title, slug) in [
        ("typed", "Untitled", "untitled-2"),
        ("numbered", "Untitled 2", "untitled-2-2"),
        ("named", "Plan", "plan"),
    ] {
        let created = save(&store, id, title, false);
        assert_eq!(created.slug, slug);
        assert!(!created.slug_pending);
        let finalized = save(&store, id, "Release notes", true);
        assert_eq!(finalized.slug, slug);
        assert!(!finalized.slug_pending);
    }
}

#[test]
fn pending_slug_survives_debounced_saves_and_finalizes_once() {
    let store = SessionStore::open_in_memory().unwrap();
    save(&store, "n1", "", false);
    save(&store, "n1", "This i", false);
    let typed = save(&store, "n1", "This is my first note", false);
    assert_eq!(typed.slug, "untitled");
    let reopened = get_note(&store.lock_conn().unwrap(), "n1")
        .unwrap()
        .unwrap();
    assert_eq!(reopened.title, "This is my first note");
    assert!(reopened.slug_pending);

    let finalized = save(&store, "n1", "This is my first note", true);
    assert_eq!(finalized.slug, "this-is-my-first-note");
    assert!(!finalized.slug_pending);

    // Renaming or clearing an established note never makes it pending.
    for title in ["Renamed", "", "Another name"] {
        let renamed = save(&store, "n1", title, true);
        assert_eq!(renamed.slug, "this-is-my-first-note");
        assert!(!renamed.slug_pending);
    }
}

#[test]
fn pending_slug_waits_for_a_real_title() {
    let store = SessionStore::open_in_memory().unwrap();
    save(&store, "n1", "", false);
    for title in ["Untitled", "   ", "Untitled 2"] {
        let saved = save(&store, "n1", title, true);
        assert_eq!(saved.slug, "untitled");
        assert!(saved.slug_pending);
    }
    assert_eq!(
        save(&store, "n1", "Auth approach", true).slug,
        "auth-approach"
    );
}

#[test]
fn finalizing_a_pending_slug_avoids_collisions() {
    let store = SessionStore::open_in_memory().unwrap();
    save(&store, "n1", "Plan", false);
    save(&store, "n2", "", false);
    let second_blank = save(&store, "n3", "", false);
    assert_eq!(second_blank.slug, "untitled-2");
    assert_eq!(save(&store, "n2", "Plan", true).slug, "plan-2");
    assert_eq!(save(&store, "n3", "Plan", true).slug, "plan-3");
}

#[test]
fn notes_from_before_slug_pending_keep_their_slugs() {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch(
        "CREATE TABLE notes (
           id TEXT PRIMARY KEY,
           slug TEXT NOT NULL UNIQUE,
           title TEXT NOT NULL,
           body TEXT NOT NULL DEFAULT '',
           tags_json TEXT NOT NULL DEFAULT '[]',
           source_session_id TEXT,
           source_cwd TEXT,
           created_at INTEGER NOT NULL,
           updated_at INTEGER NOT NULL
         );
         INSERT INTO notes (id, slug, title, created_at, updated_at)
           VALUES ('blank', 'untitled', 'Untitled', 0, 0),
                  ('named-later', 'untitled-2', 'Auth approach', 0, 0),
                  ('numbered', 'untitled-3', 'Untitled 3', 0, 0),
                  ('titled', 'plan', 'Plan', 0, 0),
                  ('cleared', 'roadmap', 'Untitled', 0, 0);",
    )
    .unwrap();

    ensure_notes_table(&conn).unwrap();
    ensure_notes_table(&conn).unwrap();

    let rows = [
        ("blank", "untitled"),
        ("named-later", "untitled-2"),
        ("numbered", "untitled-3"),
        ("titled", "plan"),
        ("cleared", "roadmap"),
    ];
    for (id, slug) in rows {
        let note = get_note(&conn, id).unwrap().unwrap();
        assert_eq!(note.slug, slug);
        assert!(!note.slug_pending);
        for finalize_slug in [false, true] {
            let saved = upsert_note(
                &conn,
                &NoteUpsert {
                    id: id.into(),
                    title: "Release notes".into(),
                    body: "edited".into(),
                    tags: Vec::new(),
                    source_session_id: None,
                    source_cwd: None,
                    finalize_slug,
                },
            )
            .unwrap();
            assert_eq!(saved.slug, slug);
            assert!(!saved.slug_pending);
        }
        let resolved: String = conn
            .query_row(
                "SELECT id FROM notes WHERE slug = ?1",
                params![slug],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(resolved, id);
    }
}

#[test]
fn placeholder_title_detection() {
    assert!(is_placeholder_title("Untitled"));
    assert!(is_placeholder_title("untitled 2"));
    assert!(is_placeholder_title("Untitled-137"));
    assert!(!is_placeholder_title("Untitled draft"));
    assert!(!is_placeholder_title("Untitled2"));
    assert!(!is_placeholder_title("My untitled"));
    // The slug cuts off at 48 chars; the meaningful suffix still counts.
    let long = format!("Untitled {} draft", "1".repeat(40));
    assert!(slugify(&long).len() <= 48);
    assert!(!is_placeholder_title(&long));
    assert!(is_placeholder_title(&format!(
        "Untitled {}",
        "1".repeat(60)
    )));
}

#[test]
fn real_title_past_the_slug_cutoff_finalizes() {
    let store = SessionStore::open_in_memory().unwrap();
    save(&store, "n1", "", false);
    let title = format!("Untitled {} draft", "1".repeat(40));
    let finalized = save(&store, "n1", &title, true);
    assert!(!finalized.slug_pending);
    assert_eq!(finalized.slug, slugify(&title));
}

#[test]
fn empty_title_becomes_untitled() {
    let store = SessionStore::open_in_memory().unwrap();
    let note = upsert(&store, "n1", "   ", "");
    assert_eq!(note.title, "Untitled");
    assert_eq!(note.slug, "untitled");
}

#[test]
fn note_image_names_are_safe_and_keep_supported_extensions() {
    assert_eq!(
        note_image_names(Path::new("/tmp/Architecture draft [2].PNG")).unwrap(),
        (
            "Architecture draft [2].PNG".into(),
            "Architecture-draft--2.png".into()
        )
    );
    assert!(note_image_names(Path::new("/tmp/archive.zip")).is_err());
}

#[test]
fn note_asset_paths_cannot_escape_app_data() {
    assert_eq!(
        validate_note_asset_path("/note-assets/note-1/123-image.png").unwrap(),
        PathBuf::from("note-assets/note-1/123-image.png")
    );
    assert!(validate_note_asset_path("/note-assets/note-1/../secret.png").is_err());
    assert!(validate_note_asset_path("/other/note-1/image.png").is_err());
}

#[test]
fn delete_removes_the_row() {
    let store = SessionStore::open_in_memory().unwrap();
    upsert(&store, "n1", "Gone", "bye");
    let conn = store.lock_conn().unwrap();
    delete_note(&conn, "n1").unwrap();
    assert!(get_note(&conn, "n1").unwrap().is_none());
    assert!(list_notes(&conn).unwrap().is_empty());
}

#[test]
fn slugify_strips_punctuation() {
    assert_eq!(slugify("Hello, World!"), "hello-world");
    assert_eq!(slugify("***"), "note");
    assert_eq!(slugify("Ä"), "note");
}

fn upsert_at(store: &SessionStore, id: &str, title: &str, body: &str, cwd: Option<&str>) {
    let conn = store.lock_conn().unwrap();
    upsert_note(
        &conn,
        &NoteUpsert {
            id: id.into(),
            title: title.into(),
            body: body.into(),
            tags: vec!["work".into()],
            source_session_id: None,
            source_cwd: cwd.map(str::to_string),
            finalize_slug: true,
        },
    )
    .unwrap();
}

#[test]
fn agent_list_includes_only_this_project_and_projectless_notes() {
    let store = SessionStore::open_in_memory().unwrap();
    upsert_at(&store, "here", "Here", "text here", Some("/repo/a"));
    upsert_at(&store, "away", "Away", "text away", Some("/repo/b"));
    upsert_at(&store, "global", "Global", "text global", None);
    let conn = store.lock_conn().unwrap();
    let notes = list_notes_for_agent(&conn, "/repo/a", 30, 0).unwrap();
    let mut ids: Vec<&str> = notes.iter().map(|note| note.id.as_str()).collect();
    ids.sort_unstable();
    assert_eq!(ids, vec!["global", "here"]);
    let here = notes.iter().find(|note| note.id == "here").unwrap();
    assert_eq!(here.preview, "text here");
    assert_eq!(here.tags, vec!["work"]);
    assert!(here.source_cwd.is_some());
    assert!(notes
        .iter()
        .find(|note| note.id == "global")
        .unwrap()
        .source_cwd
        .is_none());
    assert!(list_notes_for_agent(&conn, "/repo/b", 30, 0).unwrap().len() == 2);
    assert!(list_notes_for_agent(&conn, "/repo/c", 30, 0).unwrap().len() == 1);
}

#[test]
fn agent_read_denies_another_projects_note() {
    let store = SessionStore::open_in_memory().unwrap();
    upsert_at(&store, "here", "Here", "allowed", Some("/repo/a"));
    upsert_at(&store, "away", "Away", "secret", Some("/repo/b"));
    let conn = store.lock_conn().unwrap();
    assert!(read_note_for_agent(&conn, "/repo/a", "away")
        .unwrap()
        .is_none());
    let note = read_note_for_agent(&conn, "/repo/a", "here")
        .unwrap()
        .expect("own project note");
    assert_eq!(note.body, "allowed");
    assert!(!note.truncated);
}

#[test]
fn agent_read_caps_the_body_and_never_returns_image_data() {
    let store = SessionStore::open_in_memory().unwrap();
    let body = format!(
        "![shot](data:image/png;base64,AAAA)\n{}\nInline data:image/png;base64,BBBB here",
        "x".repeat(AGENT_BODY_CHARS + 500)
    );
    upsert_at(&store, "big", "Big", &body, None);
    let conn = store.lock_conn().unwrap();
    let note = read_note_for_agent(&conn, "/repo/a", "big")
        .unwrap()
        .expect("note");
    assert!(note.truncated);
    assert!(note.body.contains("[Truncated"));
    assert!(note.body.chars().count() < AGENT_BODY_CHARS + 200);
    assert!(!note.body.contains("data:image"));
    assert!(!note.body.contains("base64"));
    let listed = list_notes_for_agent(&conn, "/repo/a", 30, 0).unwrap();
    assert!(!listed[0].preview.contains("data:image"));
    assert!(listed[0].preview.chars().count() <= AGENT_PREVIEW_CHARS + 1);
}

#[test]
fn agent_list_caps_limit_and_honors_offset() {
    let store = SessionStore::open_in_memory().unwrap();
    for index in 0..5 {
        upsert_at(&store, &format!("n-{index}"), "Note", "body", None);
    }
    let conn = store.lock_conn().unwrap();
    assert_eq!(list_notes_for_agent(&conn, "", 300, 0).unwrap().len(), 5);
    assert_eq!(list_notes_for_agent(&conn, "", 2, 2).unwrap().len(), 2);
}
