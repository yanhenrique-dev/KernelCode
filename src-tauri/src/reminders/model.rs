//! Wire types and delivery rules for reminders.
//!
//! The derives and `camelCase` renames are the IPC contract. The delivery
//! preferences are also the JSON payload persisted in `reminder_delivery`.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    pub(super) session_id: String,
    pub(super) due_at: i64,
    pub(super) fired_at: Option<i64>,
    pub(super) title: String,
    pub(super) harness: String,
    pub(super) cwd: String,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliveryPreferences {
    pub(super) notifications_enabled: bool,
    pub(super) sound: bool,
    #[serde(default)]
    pub(super) project_rules: HashMap<String, ProjectDeliveryRule>,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
pub struct ProjectDeliveryRule {
    pub(super) enabled: bool,
    pub(super) after: i64,
}

impl DeliveryPreferences {
    pub(super) fn allows(&self, reminder: &Reminder) -> bool {
        self.notifications_enabled
            && self
                .project_rules
                .get(&reminder.session_id)
                .is_some_and(|rule| rule.enabled && reminder.due_at > rule.after)
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenReminder {
    pub(super) session_id: String,
    pub(super) due_at: i64,
    #[serde(skip)]
    pub(super) window_label: Option<String>,
}
