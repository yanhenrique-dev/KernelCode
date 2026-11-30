use tauri::{AppHandle, Emitter};

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    // Linux has no native application menu; keyboard shortcuts live in the
    // web UI.
    let _ = app;
    Ok(())
}

pub fn dispatch(app: &AppHandle, id: &str) {
    match id {
        "new_window" => {
            let _ = crate::window::open_new_window(app);
        }
        "quit" => crate::window::request_quit(app),
        "close_other_tabs" | "next_tab" | "prev_tab" | "back_tab" | "forward_tab"
        | "split_right" | "split_down" | "focus_left" | "focus_right" | "focus_up"
        | "focus_down" | "sidebar_opacity" | "open_project" | "go_to_file" | "open_search"
        | "open_inbox" | "open_notes" | "find_in_project" | "find" | "new_terminal"
        | "new_terminal_tab" | "toggle_terminal" | "open_model_picker" | "open_settings"
        | "check_for_updates" => {
            let _ = app.emit(id, ());
        }
        // New Tab, Close Tab, Sidebar, Zoom, Reload, Command Palette, and Close All Tabs target
        // one window: a broadcast would make every window act on a single menu click. New Tab and
        // Close Tab also open or close a dock terminal when that window's dock has focus.
        "new_tab"
        | "close_tab"
        | "toggle_sidebar"
        | "toggle_session_sidebar"
        | "zoom_in"
        | "zoom_out"
        | "zoom_reset"
        | "reload"
        | "open_command_palette"
        | "close_all_tabs" => emit_to_focused(app, id),
        _ => {}
    }
}

/// Emit `id` to the focused window, falling back to a visible one, then any.
fn emit_to_focused(app: &AppHandle, id: &str) {
    let windows = crate::window::workspace_windows(app);
    let target = windows
        .iter()
        .find(|window| window.is_focused().unwrap_or(false))
        .or_else(|| {
            windows
                .iter()
                .find(|window| window.is_visible().unwrap_or(false))
        })
        .or(windows.first());
    match target {
        Some(window) => {
            let _ = app.emit_to(window.label(), id, ());
        }
        None => {
            let _ = app.emit(id, ());
        }
    }
}
