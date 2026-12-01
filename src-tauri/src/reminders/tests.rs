//! Behavior pins for the reminders module.

use std::collections::HashMap;

use rusqlite::{params, Connection};

use crate::session_store::SessionStore;

use super::model::{DeliveryPreferences, ProjectDeliveryRule, Reminder};
use super::storage::{clear, list, load_preferences, save_preferences, set, take_due};

fn seed(conn: &Connection, id: &str, cwd: &str) {
    conn.execute(
        "INSERT INTO sessions (id, cwd, harness, model, runtime_mode, title,
         created_at, updated_at, has_user_message) VALUES (?1, ?2, 'opencode', '',
         'full-access', 'A saved conversation', 1, 1, 1)",
        params![id, cwd],
    )
    .unwrap();
}

#[test]
fn delivery_preferences_survive_a_restart() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.lock_conn().unwrap();
    let mut rules = HashMap::new();
    rules.insert(
        "session-1".to_string(),
        ProjectDeliveryRule {
            enabled: true,
            after: 42,
        },
    );
    let preferences = DeliveryPreferences {
        notifications_enabled: true,
        sound: false,
        project_rules: rules,
    };
    save_preferences(&mut conn, &preferences).unwrap();
    let loaded = load_preferences(&conn).unwrap();
    assert!(loaded.notifications_enabled);
    assert!(!loaded.sound);
    assert_eq!(loaded.project_rules["session-1"].after, 42);
    let reminder = Reminder {
        session_id: "session-1".into(),
        due_at: 43,
        fired_at: None,
        title: "hi".into(),
        harness: "opencode".into(),
        cwd: "/one".into(),
    };
    assert!(loaded.allows(&reminder));
}

#[test]
fn due_reminders_are_claimed_once_across_projects_and_remain_visible() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.lock_conn().unwrap();
    seed(&conn, "first", "/one");
    seed(&conn, "second", "/two");
    set(&mut conn, &["first".into()], 200, 100).unwrap();
    set(&mut conn, &["second".into()], 400, 100).unwrap();
    assert!(take_due(&mut conn, 199, |_| true).unwrap().is_empty());
    let due = take_due(&mut conn, 200, |_| true).unwrap();
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].session_id, "first");
    assert!(take_due(&mut conn, 300, |_| true).unwrap().is_empty());
    assert_eq!(list(&conn).unwrap().len(), 2);
    assert_eq!(take_due(&mut conn, 500, |_| true).unwrap()[0].cwd, "/two");
}

#[test]
fn project_rules_wait_for_resolution_and_suppress_due_reminders_without_replay() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.lock_conn().unwrap();
    seed(&conn, "muted", "/one");
    seed(&conn, "timed", "/two");
    set(&mut conn, &["muted".into(), "timed".into()], 200, 100).unwrap();
    let mut preferences: DeliveryPreferences =
        serde_json::from_str(r#"{"notificationsEnabled":true,"sound":false}"#).unwrap();
    assert!(take_due(&mut conn, 300, |reminder| {
        preferences.project_rules.contains_key(&reminder.session_id)
    })
    .unwrap()
    .is_empty());
    assert!(list(&conn)
        .unwrap()
        .iter()
        .all(|reminder| reminder.fired_at.is_none()));

    preferences.project_rules.insert(
        "muted".into(),
        ProjectDeliveryRule {
            enabled: false,
            after: 0,
        },
    );
    let due = take_due(&mut conn, 300, |reminder| {
        preferences.project_rules.contains_key(&reminder.session_id)
    })
    .unwrap();
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].session_id, "muted");
    assert!(!preferences.allows(&due[0]));

    preferences.project_rules.insert(
        "timed".into(),
        ProjectDeliveryRule {
            enabled: true,
            after: 200,
        },
    );
    let due = take_due(&mut conn, 300, |reminder| {
        preferences.project_rules.contains_key(&reminder.session_id)
    })
    .unwrap();
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].session_id, "timed");
    assert!(!preferences.allows(&due[0]));
    assert!(list(&conn)
        .unwrap()
        .iter()
        .all(|reminder| reminder.fired_at.is_some()));

    preferences.project_rules.get_mut("muted").unwrap().enabled = true;
    assert!(take_due(&mut conn, 400, |_| true).unwrap().is_empty());
    set(&mut conn, &["timed".into()], 500, 400).unwrap();
    let due = take_due(&mut conn, 500, |_| true).unwrap();
    assert_eq!(due.len(), 1);
    assert!(preferences.allows(&due[0]));
}

#[test]
fn reschedule_rearms_and_old_notification_cannot_clear_it() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.lock_conn().unwrap();
    seed(&conn, "session", "/one");
    let ids = ["session".into()];
    set(&mut conn, &ids, 200, 100).unwrap();
    assert_eq!(take_due(&mut conn, 200, |_| true).unwrap().len(), 1);
    set(&mut conn, &ids, 500, 200).unwrap();
    clear(&mut conn, &ids, Some(200)).unwrap();
    let remaining = list(&conn).unwrap();
    assert_eq!(remaining.len(), 1);
    assert_eq!(remaining[0].due_at, 500);
    assert!(remaining[0].fired_at.is_none());
    assert_eq!(take_due(&mut conn, 500, |_| true).unwrap().len(), 1);
    clear(&mut conn, &ids, Some(500)).unwrap();
    assert!(list(&conn).unwrap().is_empty());
}

#[test]
fn cancellation_and_session_deletion_remove_reminders() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.lock_conn().unwrap();
    seed(&conn, "first", "/one");
    seed(&conn, "second", "/two");
    set(&mut conn, &["first".into(), "second".into()], 200, 100).unwrap();
    clear(&mut conn, &["first".into()], None).unwrap();
    conn.execute("DELETE FROM sessions WHERE id = 'second'", [])
        .unwrap();
    assert!(take_due(&mut conn, 300, |_| true).unwrap().is_empty());
    assert!(list(&conn).unwrap().is_empty());
}

#[test]
fn invalid_batch_and_past_time_do_not_partially_save() {
    let store = SessionStore::open_in_memory().unwrap();
    let mut conn = store.lock_conn().unwrap();
    seed(&conn, "session", "/one");
    assert!(set(&mut conn, &["session".into(), "missing".into()], 200, 100).is_err());
    assert!(list(&conn).unwrap().is_empty());
    assert!(set(&mut conn, &["session".into()], 100, 100).is_err());
    assert!(list(&conn).unwrap().is_empty());
}

#[test]
fn reopening_catches_missed_reminders_without_reannouncing_fired_ones() {
    let path = std::env::temp_dir().join(format!(
        "kernelcode-reminders-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    {
        let store = SessionStore::open(path.join("test.db")).unwrap();
        let mut conn = store.lock_conn().unwrap();
        seed(&conn, "missed", "/one");
        seed(&conn, "fired", "/two");
        set(&mut conn, &["fired".into()], 200, 100).unwrap();
        set(&mut conn, &["missed".into()], 400, 100).unwrap();
        assert_eq!(take_due(&mut conn, 300, |_| true).unwrap().len(), 1);
    }
    {
        let store = SessionStore::open(path.join("test.db")).unwrap();
        let mut conn = store.lock_conn().unwrap();
        let due = take_due(&mut conn, 900, |_| true).unwrap();
        assert_eq!(due.len(), 1);
        assert_eq!(due[0].session_id, "missed");
        assert_eq!(list(&conn).unwrap().len(), 2);
        assert!(take_due(&mut conn, 1000, |_| true).unwrap().is_empty());
    }
    std::fs::remove_dir_all(path).unwrap();
}
