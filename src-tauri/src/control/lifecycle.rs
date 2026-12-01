//! Process lifecycle hooks: window teardown and child enrichment.

use std::process::Command;

use tauri::{AppHandle, Manager};

use super::model::ControlHost;
use super::scratch::configure_worker_scratch;

pub fn window_closed(app: &AppHandle, label: &str) {
    let host = app.state::<ControlHost>();
    let ids = {
        let Ok(inner) = host.inner.lock() else { return };
        inner.window_sessions(label)
    };
    for id in &ids {
        let _ = crate::harness::harness_kill(app.state(), id.clone());
    }
    if let Ok(mut inner) = host.inner.lock() {
        inner.close_window(label);
    };
}

pub fn configure_child(app: &AppHandle, session_id: &str, cmd: &mut Command) {
    cmd.env_remove("KERNELCODE_CONTROL_ENDPOINT")
        .env_remove("KERNELCODE_CONTROL_TOKEN")
        .env_remove("KERNELCODE_APP_ENDPOINT")
        .env_remove("KERNELCODE_APP_TOKEN");
    let Some(host) = app.try_state::<ControlHost>() else {
        return;
    };
    let Ok(inner) = host.inner.lock() else {
        return;
    };
    if let Some(grant) = inner.grants.get(session_id) {
        cmd.env("KERNELCODE_CONTROL_ENDPOINT", &host.endpoint)
            .env("KERNELCODE_CONTROL_TOKEN", &grant.token);
    }
    if let Some(grant) = inner.app_grants.get(session_id) {
        cmd.env("KERNELCODE_APP_ENDPOINT", &host.endpoint)
            .env("KERNELCODE_APP_TOKEN", &grant.token);
    }
    if let Some(scratch) = inner.scratch.get(session_id) {
        configure_worker_scratch(cmd, scratch);
    }
}
