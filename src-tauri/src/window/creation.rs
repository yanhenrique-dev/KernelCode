//! Opening and configuring workspace windows.

use std::sync::atomic::{AtomicU32, Ordering};

use crate::error::{AppError, AppResult};

use tauri::{AppHandle, WebviewWindow, WebviewWindowBuilder};

static WINDOW_COUNTER: AtomicU32 = AtomicU32::new(1);

pub fn open_new_window(app: &AppHandle) -> AppResult<()> {
    open_session_window(app, true).map(|_| ())
}

fn configure_session_window(config: &mut tauri::utils::config::WindowConfig, reveal: bool) {
    config.visible = reveal;
    config.focus = reveal;
}

pub fn open_session_window(app: &AppHandle, reveal: bool) -> AppResult<WebviewWindow> {
    let mut config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .ok_or("missing main window config")?
        .clone();

    configure_session_window(&mut config, reveal);
    let id = WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed);
    config.label = if reveal {
        format!("window-{id}")
    } else {
        format!("quick-session-{}", uuid::Uuid::new_v4())
    };

    let build = || {
        WebviewWindowBuilder::from_config(app, &config)
            .map_err(|err| AppError::from(err.to_string()))?
            .build()
            .map_err(|err| AppError::from(err.to_string()))
    };
    let window = build()?;

    {
        let _ = window.set_decorations(false);
        let _ = window.set_shadow(true);
    }

    if reveal {
        let _ = window.set_focus();
    }
    Ok(window)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn background_session_creation_overrides_main_windows_visible_and_focus_defaults() {
        let mut config = tauri::utils::config::WindowConfig {
            visible: true,
            focus: true,
            ..Default::default()
        };
        configure_session_window(&mut config, false);
        assert!(!config.visible);
        assert!(!config.focus);
    }

    #[test]
    fn explicit_reveal_creates_a_visible_focused_session_window() {
        let mut config = tauri::utils::config::WindowConfig {
            visible: false,
            focus: false,
            ..Default::default()
        };
        configure_session_window(&mut config, true);
        assert!(config.visible);
        assert!(config.focus);
    }
}
