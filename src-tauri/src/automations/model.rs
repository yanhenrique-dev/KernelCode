//! Automation definitions, triggers and their persisted representation.
//!
//! The field visibility stays inside the `automations` subtree; serde still
//! owns the wire and database format.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

pub(super) const MAX_NAME: usize = 200;
pub(super) const MAX_PROMPT: usize = 1_000_000;
pub(super) const MAX_TRIGGERS: usize = 20;
pub(super) const MAX_RUNS_PER_AUTOMATION: i64 = 100;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Automation {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) prompt: String,
    pub(super) harness: String,
    pub(super) model: String,
    #[serde(default)]
    pub(super) model_settings: HashMap<String, String>,
    pub(super) cwd: String,
    pub(super) workspace_mode: String,
    #[serde(default)]
    pub(super) worktree_cwd: String,
    #[serde(default)]
    pub(super) session_folder_id: String,
    pub(super) reuse_session: bool,
    pub(super) runtime_mode: String,
    #[serde(default = "default_trigger_kind")]
    pub(super) trigger_kind: String,
    #[serde(default)]
    pub(super) trigger_event: String,
    pub(super) schedule_kind: String,
    pub(super) minute: i64,
    pub(super) time: String,
    pub(super) day_of_week: i64,
    #[serde(default)]
    pub(super) triggers: Option<Vec<AutomationTrigger>>,
    pub(super) missed_run_grace_minutes: i64,
    pub(super) enabled: bool,
    pub(super) next_run_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) last_run_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) last_run_status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) last_run_error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) last_session_id: Option<String>,
    pub(super) created_at: i64,
    pub(super) updated_at: i64,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationUpsert {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) prompt: String,
    pub(super) harness: String,
    pub(super) model: String,
    #[serde(default)]
    pub(super) model_settings: HashMap<String, String>,
    pub(super) cwd: String,
    pub(super) workspace_mode: String,
    #[serde(default)]
    pub(super) worktree_cwd: String,
    #[serde(default)]
    pub(super) session_folder_id: String,
    #[serde(default)]
    pub(super) reuse_session: bool,
    pub(super) runtime_mode: String,
    #[serde(default = "default_trigger_kind")]
    pub(super) trigger_kind: String,
    #[serde(default)]
    pub(super) trigger_event: String,
    pub(super) schedule_kind: String,
    pub(super) minute: i64,
    pub(super) time: String,
    pub(super) day_of_week: i64,
    #[serde(default)]
    pub(super) triggers: Option<Vec<AutomationTrigger>>,
    pub(super) missed_run_grace_minutes: i64,
    #[serde(default = "default_true")]
    pub(super) enabled: bool,
    pub(super) next_run_at: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationRun {
    pub(super) id: String,
    pub(super) automation_id: String,
    pub(super) trigger: String,
    pub(super) scheduled_for: i64,
    pub(super) created_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) started_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) completed_at: Option<i64>,
    pub(super) status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) event_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) event_kind: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) event: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(super) prompt: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationTrigger {
    #[serde(default)]
    pub(super) id: String,
    pub(super) kind: String,
    #[serde(default)]
    pub(super) event: String,
    #[serde(default = "default_schedule_kind")]
    pub(super) schedule_kind: String,
    #[serde(default)]
    pub(super) minute: i64,
    #[serde(default = "default_time")]
    pub(super) time: String,
    #[serde(default = "default_day_of_week")]
    pub(super) day_of_week: i64,
    #[serde(default)]
    pub(super) repos: Vec<String>,
    #[serde(default)]
    pub(super) repo: String,
    #[serde(default)]
    pub(super) branch: String,
    #[serde(default = "default_actor")]
    pub(super) actor: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DueAutomationRun {
    pub(super) automation: Automation,
    pub(super) run: AutomationRun,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationEventClaim {
    pub(super) event_key: String,
    pub(super) event_kind: String,
    pub(super) event: String,
    pub(super) scheduled_for: i64,
    pub(super) prompt: String,
}

pub(super) fn default_true() -> bool {
    true
}

pub(super) fn default_trigger_kind() -> String {
    "time".into()
}

pub(super) fn default_schedule_kind() -> String {
    "weekdays".into()
}

pub(super) fn default_time() -> String {
    "09:00".into()
}

pub(super) fn default_day_of_week() -> i64 {
    1
}

pub(super) fn default_actor() -> String {
    "anyone".into()
}

/// Auto-accept edits, auto and workspace write are retired; a definition
/// written before their removal keeps loading instead of failing its next save
/// with an invalid run mode. Retired and unknown values fall back to
/// supervised, so an upgrade never grants more access than the user chose.
pub(super) fn stored_runtime_mode(value: &str) -> String {
    match value {
        "supervised" | "full-access" => value,
        _ => "supervised",
    }
    .to_string()
}
