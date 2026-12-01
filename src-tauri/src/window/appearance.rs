//! Window transparency and blur commands.

use serde::Deserialize;

use crate::error::{AppError, AppResult};

use tauri::window::Color;
use tauri::WebviewWindow;

/// The page colour to fill the window with when glass is off. Not a constant:
/// Linux can turn glass off in dark mode, not just light.
#[derive(Clone, Copy, Deserialize)]
pub struct Rgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Rgb {
    fn fill(self) -> Color {
        Color(self.r, self.g, self.b, 255)
    }
}

/// Window transparency. Blur is a separate KWin effect (`set_window_background_blur`).
#[tauri::command]
pub fn set_window_glass_enabled(window: WebviewWindow, enabled: bool, background: Rgb) {
    let _ = window.set_background_color(Some(if enabled {
        Color(0, 0, 0, 0)
    } else {
        background.fill()
    }));
}

/// Blur behind the window. On Wayland, KWin applies it through
/// `ext_background_effect_v1`; the radius is a KWin setting, so the value the
/// settings page stores only has meaning on platforms that take one. The call
/// hops to the main thread because it touches GTK.
#[tauri::command]
pub async fn set_window_background_blur(window: WebviewWindow, enabled: bool) -> AppResult<bool> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    {
        let handle = window.clone();
        window
            .run_on_main_thread(move || {
                let _ = tx.send(crate::kde_blur::set(&handle, enabled));
            })
            .map_err(|err| AppError::from(err.to_string()))?;
    }
    rx.await.map_err(|err| AppError::from(err.to_string()))?
}
