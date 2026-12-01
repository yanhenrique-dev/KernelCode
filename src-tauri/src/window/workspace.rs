//! Workspace window listing and visibility.

use crate::error::{AppError, AppResult};

use super::creation::open_new_window;
use tauri::{AppHandle, Manager, WebviewWindow};

/// Every workspace window, sorted by label.
pub fn workspace_windows(app: &AppHandle) -> Vec<WebviewWindow> {
    let mut windows: Vec<WebviewWindow> = app.webview_windows().into_values().collect();
    windows.sort_by(|a, b| a.label().cmp(b.label()));
    windows
}

pub(crate) fn workspace_labels(app: &AppHandle) -> Vec<String> {
    workspace_windows(app)
        .iter()
        .map(|window| window.label().to_string())
        .collect()
}

/// Bring hidden windows back; open a new one when none exist.
pub fn show_hidden_or_open_new(app: &AppHandle) -> AppResult<()> {
    let windows = workspace_windows(app);
    if windows.is_empty() {
        return open_new_window(app);
    }
    for window in &windows {
        let _ = window.unminimize();
        let _ = window.show();
    }
    windows
        .first()
        .ok_or("missing window")?
        .set_focus()
        .map_err(|err| AppError::from(err.to_string()))
}

/// True when an autostart entry launched this process with `--minimized`.
pub fn launched_minimized() -> bool {
    std::env::args_os().any(|arg| arg == "--minimized")
}

/// window-state can restore a window as hidden after a quit-while-hidden.
pub fn ensure_launch_window_visible(app: &AppHandle) {
    let windows = workspace_windows(app);
    if launched_minimized() {
        // window-state may have restored a visible flag; a background start
        // stays hidden until the user asks for the window again.
        for window in &windows {
            let _ = window.hide();
        }
        return;
    }
    if windows.is_empty() {
        return;
    }
    let any_visible = windows
        .iter()
        .any(|window| window.is_visible().unwrap_or(false));
    if any_visible {
        return;
    }
    let _ = show_hidden_or_open_new(app);
}

/// Close with a running chat hides the webview so the harness child keeps going.
#[tauri::command]
pub fn hide_window(window: WebviewWindow) -> AppResult<()> {
    window.hide().map_err(|err| AppError::from(err.to_string()))
}

/// Finish an idle close. `destroy` skips CloseRequested so the JS handler
/// does not loop; `close` would fire it again.
#[tauri::command]
pub fn destroy_window(window: WebviewWindow) -> AppResult<()> {
    window
        .destroy()
        .map_err(|err| AppError::from(err.to_string()))
}
