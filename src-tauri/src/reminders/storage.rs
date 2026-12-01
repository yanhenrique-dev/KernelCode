//! SQLite persistence for reminders and delivery preferences.

use rusqlite::{params, Connection};

use crate::error::{AppError, AppResult};
use crate::session_store::validate_id;

use super::model::{DeliveryPreferences, Reminder};

const DELIVERY_KEY: &str = "delivery";

pub(crate) fn ensure_table(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS session_reminders (
           session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
           due_at INTEGER NOT NULL CHECK (due_at > 0),
           fired_at INTEGER
         );
         CREATE INDEX IF NOT EXISTS session_reminders_pending
         ON session_reminders (due_at) WHERE fired_at IS NULL;
         CREATE TABLE IF NOT EXISTS reminder_delivery (
           key TEXT PRIMARY KEY,
           json TEXT NOT NULL
         );",
    )
}

pub(super) fn list(conn: &Connection) -> rusqlite::Result<Vec<Reminder>> {
    let mut statement = conn.prepare(
        "SELECT r.session_id, r.due_at, r.fired_at, s.title, s.harness, s.cwd
         FROM session_reminders r JOIN sessions s ON s.id = r.session_id
         ORDER BY r.due_at, r.session_id",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(Reminder {
            session_id: row.get(0)?,
            due_at: row.get(1)?,
            fired_at: row.get(2)?,
            title: row.get(3)?,
            harness: row.get(4)?,
            cwd: row.get(5)?,
        })
    })?;
    rows.collect()
}

pub(super) fn set(conn: &mut Connection, ids: &[String], due_at: i64, now: i64) -> AppResult<()> {
    if due_at <= now || due_at > 8_640_000_000_000_000 {
        return Err("Choose a reminder time in the future.".into());
    }
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    for id in ids {
        validate_id(id, "session")?;
        let valid: bool = tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sessions
                 WHERE id = ?1 AND has_user_message = 1 AND inbox_ask IS NULL)",
                [id],
                |row| row.get(0),
            )
            .map_err(|error| error.to_string())?;
        if !valid {
            return Err("This conversation must be saved before adding a reminder.".into());
        }
        tx.execute(
            "INSERT INTO session_reminders (session_id, due_at) VALUES (?1, ?2)
             ON CONFLICT(session_id) DO UPDATE SET due_at = excluded.due_at, fired_at = NULL",
            params![id, due_at],
        )
        .map_err(|error| error.to_string())?;
    }
    tx.commit()
        .map_err(|error| AppError::from(error.to_string()))
}

pub(super) fn clear(
    conn: &mut Connection,
    ids: &[String],
    expected_due_at: Option<i64>,
) -> AppResult<()> {
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    for id in ids {
        validate_id(id, "session")?;
        tx.execute(
            "DELETE FROM session_reminders WHERE session_id = ?1
             AND (?2 IS NULL OR due_at = ?2)",
            params![id, expected_due_at],
        )
        .map_err(|error| error.to_string())?;
    }
    tx.commit()
        .map_err(|error| AppError::from(error.to_string()))
}

/// Claim in the database before dispatch, so restarts and multiple windows
/// cannot repeatedly announce the same reminder. Due items remain until handled,
/// including when OS delivery fails or the process exits during dispatch.
pub(super) fn take_due(
    conn: &mut Connection,
    now: i64,
    is_ready: impl Fn(&Reminder) -> bool,
) -> rusqlite::Result<Vec<Reminder>> {
    let tx = conn.transaction()?;
    let due = list(&tx)?
        .into_iter()
        .filter(|reminder| {
            reminder.due_at <= now && reminder.fired_at.is_none() && is_ready(reminder)
        })
        .collect::<Vec<_>>();
    for reminder in &due {
        tx.execute(
            "UPDATE session_reminders SET fired_at = ?1 WHERE session_id = ?2",
            params![now, reminder.session_id],
        )?;
    }
    tx.commit()?;
    Ok(due)
}

/// Delivery rules are persisted in SQLite: a reminder due while no window is
/// mounted must still be delivered with the rules the user last saved.
pub(super) fn load_preferences(conn: &Connection) -> Option<DeliveryPreferences> {
    conn.query_row(
        "SELECT json FROM reminder_delivery WHERE key = ?1",
        params![DELIVERY_KEY],
        |row| row.get::<_, String>(0),
    )
    .ok()
    .and_then(|json| serde_json::from_str(&json).ok())
}

pub(super) fn save_preferences(
    conn: &mut Connection,
    preferences: &DeliveryPreferences,
) -> AppResult<()> {
    let json = serde_json::to_string(preferences).map_err(|error| error.to_string())?;
    conn.execute(
        "INSERT INTO reminder_delivery (key, json) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET json = excluded.json",
        params![DELIVERY_KEY, json],
    )
    .map_err(|error| AppError::from(error.to_string()))?;
    Ok(())
}
