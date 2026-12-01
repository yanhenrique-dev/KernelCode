//! Behavior pins for the automations module.

use std::collections::HashMap;

use rusqlite::{params, Connection};

use super::model::{stored_runtime_mode, Automation, AutomationRun, MAX_RUNS_PER_AUTOMATION};
use super::store::{ensure_tables, trim_history, write_run};
use super::triggers::{hydrate_triggers, trigger_from_fields, validate_event_key};
use super::validation::{valid_time, validate_trigger};

#[test]
fn validates_time_fields() {
    assert!(valid_time("09:30"));
    assert!(valid_time("23:59"));
    assert!(!valid_time("24:00"));
    assert!(!valid_time("9:30"));
}

#[test]
fn retired_access_modes_load_as_supervised() {
    for mode in ["auto-accept-edits", "auto", "workspace-write"] {
        assert_eq!(stored_runtime_mode(mode), "supervised", "{mode}");
    }
    for mode in ["supervised", "full-access"] {
        assert_eq!(stored_runtime_mode(mode), mode, "{mode}");
    }
}

#[test]
fn existing_automations_default_to_time_triggers() {
    let automation = Automation {
        id: "automation-id".into(),
        name: "Audit".into(),
        prompt: "Review the repository".into(),
        harness: "opencode".into(),
        model: "model".into(),
        model_settings: HashMap::new(),
        cwd: "/tmp".into(),
        workspace_mode: "worktree".into(),
        worktree_cwd: String::new(),
        session_folder_id: String::new(),
        reuse_session: false,
        runtime_mode: "full-access".into(),
        trigger_kind: "github".into(),
        trigger_event: "pull_request_opened".into(),
        schedule_kind: "weekdays".into(),
        minute: 0,
        time: "09:00".into(),
        day_of_week: 1,
        triggers: None,
        missed_run_grace_minutes: 720,
        enabled: true,
        next_run_at: 1,
        last_run_at: None,
        last_run_status: None,
        last_run_error: None,
        last_session_id: None,
        created_at: 1,
        updated_at: 1,
    };
    let mut stored = serde_json::to_value(automation).unwrap();
    stored
        .as_object_mut()
        .unwrap()
        .remove("triggerKind")
        .unwrap();
    stored
        .as_object_mut()
        .unwrap()
        .remove("triggerEvent")
        .unwrap();

    let restored: Automation = serde_json::from_value(stored).unwrap();
    assert_eq!(restored.trigger_kind, "time");
    assert!(restored.trigger_event.is_empty());
}

#[test]
fn missing_triggers_hydrate_from_legacy_fields() {
    let automation = Automation {
        id: "automation-id".into(),
        name: "Audit".into(),
        prompt: "Review the repository".into(),
        harness: "opencode".into(),
        model: "model".into(),
        model_settings: HashMap::new(),
        cwd: "/tmp".into(),
        workspace_mode: "worktree".into(),
        worktree_cwd: String::new(),
        session_folder_id: String::new(),
        reuse_session: false,
        runtime_mode: "full-access".into(),
        trigger_kind: "gitlab".into(),
        trigger_event: "merge_request_opened".into(),
        schedule_kind: "weekdays".into(),
        minute: 0,
        time: "09:00".into(),
        day_of_week: 1,
        triggers: None,
        missed_run_grace_minutes: 720,
        enabled: true,
        next_run_at: 1,
        last_run_at: None,
        last_run_status: None,
        last_run_error: None,
        last_session_id: None,
        created_at: 1,
        updated_at: 1,
    };
    let mut stored = serde_json::to_value(&automation).unwrap();
    stored.as_object_mut().unwrap().remove("triggers");
    let mut restored: Automation = serde_json::from_value(stored).unwrap();
    assert!(restored.triggers.is_none());
    hydrate_triggers(&mut restored);
    let triggers = restored.triggers.as_ref().unwrap();
    assert_eq!(triggers.len(), 1);
    assert_eq!(triggers[0].kind, "gitlab");
    assert_eq!(triggers[0].event, "merge_request_opened");
}

#[test]
fn empty_triggers_stay_empty() {
    let mut restored: Automation = serde_json::from_value(serde_json::json!({
        "id": "automation-id",
        "name": "Audit",
        "prompt": "Review the repository",
        "harness": "opencode",
        "model": "model",
        "cwd": "/tmp",
        "workspaceMode": "worktree",
        "reuseSession": false,
        "runtimeMode": "full-access",
        "triggerKind": "time",
        "triggerEvent": "",
        "scheduleKind": "weekdays",
        "minute": 0,
        "time": "09:00",
        "dayOfWeek": 1,
        "triggers": [],
        "missedRunGraceMinutes": 720,
        "enabled": true,
        "nextRunAt": 1,
        "createdAt": 1,
        "updatedAt": 1
    }))
    .unwrap();
    hydrate_triggers(&mut restored);
    assert!(restored.triggers.as_ref().unwrap().is_empty());
}

#[test]
fn trims_run_history_to_the_configured_limit() {
    let conn = Connection::open_in_memory().unwrap();
    ensure_tables(&conn).unwrap();
    conn.execute(
        "INSERT INTO automations (id, definition_json, enabled, next_run_at, updated_at)
         VALUES ('automation-id', '{}', 1, 1, 1)",
        [],
    )
    .unwrap();
    for index in 0..=MAX_RUNS_PER_AUTOMATION {
        let run = AutomationRun {
            id: format!("run-{index}"),
            automation_id: "automation-id".into(),
            trigger: "manual".into(),
            scheduled_for: index,
            created_at: index,
            started_at: None,
            completed_at: Some(index),
            status: "succeeded".into(),
            session_id: None,
            error: None,
            event_key: None,
            event_kind: None,
            event: None,
            prompt: Some("Run the automation".into()),
        };
        write_run(&conn, &run).unwrap();
    }

    trim_history(&conn, "automation-id").unwrap();

    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM automation_runs WHERE automation_id = 'automation-id'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, MAX_RUNS_PER_AUTOMATION);
}

#[test]
fn trim_history_preserves_nonterminal_runs() {
    let conn = Connection::open_in_memory().unwrap();
    ensure_tables(&conn).unwrap();
    conn.execute(
        "INSERT INTO automations (id, definition_json, enabled, next_run_at, updated_at)
         VALUES ('automation-id', '{}', 1, 1, 1)",
        [],
    )
    .unwrap();
    for index in 0..=MAX_RUNS_PER_AUTOMATION {
        let run = AutomationRun {
            id: format!("run-{index}"),
            automation_id: "automation-id".into(),
            trigger: "manual".into(),
            scheduled_for: index,
            created_at: index,
            started_at: None,
            completed_at: None,
            status: "pending".into(),
            session_id: None,
            error: None,
            event_key: None,
            event_kind: None,
            event: None,
            prompt: Some("Run the automation".into()),
        };
        write_run(&conn, &run).unwrap();
    }

    trim_history(&conn, "automation-id").unwrap();

    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM automation_runs WHERE automation_id = 'automation-id'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(count, MAX_RUNS_PER_AUTOMATION + 1);
}

#[test]
fn accepts_inbox_event_keys() {
    assert!(validate_event_key("github:pr:acme/web:12").is_ok());
    assert!(validate_event_key("linear:issue:eng-12").is_ok());
    assert!(validate_event_key("jira:issue:10042").is_ok());
    assert!(validate_event_key("azuredevops:pr:acme/web:12").is_ok());
    assert!(validate_event_key("").is_err());
    assert!(validate_event_key("github:pr:acme web:12").is_err());
}

#[test]
fn accepts_jira_triggers() {
    let trigger = trigger_from_fields(
        "jira-trigger",
        "jira",
        "issue_created",
        "weekdays",
        0,
        "09:00",
        1,
    );
    assert!(validate_trigger(&trigger).is_ok());
}

#[test]
fn accepts_azure_devops_triggers() {
    let trigger = trigger_from_fields(
        "trigger-id",
        "azuredevops",
        "pull_request_appeared",
        "weekdays",
        0,
        "09:00",
        1,
    );
    assert!(validate_trigger(&trigger).is_ok());
}

#[test]
fn claims_each_event_key_once() {
    let conn = Connection::open_in_memory().unwrap();
    ensure_tables(&conn).unwrap();
    conn.execute(
        "INSERT INTO automations (id, definition_json, enabled, next_run_at, updated_at)
         VALUES ('automation-id', '{}', 1, 1, 1)",
        [],
    )
    .unwrap();
    let claim = || {
        conn.execute(
            "INSERT OR IGNORE INTO automation_event_claims
             (automation_id, event_key, created_at) VALUES (?1, ?2, ?3)",
            params!["automation-id", "github:pr:acme/web:12", 1],
        )
        .unwrap()
    };

    assert_eq!(claim(), 1);
    assert_eq!(claim(), 0);
}
