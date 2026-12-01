//! Presence models and the validation applied before anything reaches Discord.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// Discord truncates every activity field at 128 characters; keep a margin.
pub(super) const MAX_FIELD_CHARS: usize = 120;

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceActivity {
    #[serde(default)]
    pub details: String,
    #[serde(default)]
    pub state: Option<String>,
    /// Start of the current turn, in Unix milliseconds.
    #[serde(default)]
    pub started_at: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceUser {
    pub id: String,
    pub username: String,
    pub global_name: Option<String>,
    pub avatar: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresenceStatus {
    pub enabled: bool,
    pub connected: bool,
    pub reason: Option<String>,
    pub user: Option<PresenceUser>,
}

fn sanitize_field(value: &str) -> String {
    value
        .replace(['\n', '\r', '\t'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(MAX_FIELD_CHARS)
        .collect()
}

pub(super) fn sanitize_activity(activity: PresenceActivity) -> Option<PresenceActivity> {
    let details = sanitize_field(&activity.details);
    let state = activity.state.as_deref().map(sanitize_field);
    let state = state.filter(|value| !value.is_empty());
    if details.is_empty() && state.is_none() {
        return None;
    }
    Some(PresenceActivity {
        details,
        state,
        started_at: activity.started_at.filter(|value| *value > 0),
    })
}

pub(super) fn activity_json(activity: &PresenceActivity) -> Value {
    let mut object = serde_json::Map::new();
    if !activity.details.is_empty() {
        object.insert("details".into(), Value::String(activity.details.clone()));
    }
    if let Some(state) = &activity.state {
        object.insert("state".into(), Value::String(state.clone()));
    }
    if let Some(start) = activity.started_at {
        object.insert("timestamps".into(), json!({ "start": start }));
    }
    // Watching instead of Playing: an editor should not claim a game, and the
    // client does not attach the "time played" counter to it.
    object.insert("type".into(), json!(3));
    object.insert(
        "assets".into(),
        json!({ "large_image": "logo", "large_text": "KernelCode" }),
    );
    Value::Object(object)
}
