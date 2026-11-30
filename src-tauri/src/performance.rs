//! WebKitGTK switches that must be in the environment before the webview is
//! created, so they live in a small file the frontend writes and boot reads.
//!
//! The values only apply to the next launch. `BOOT` keeps what the running
//! process actually picked up so the settings UI can tell the user the switch
//! is saved but not in effect yet.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

const APP_IDENTIFIER: &str = "com.kernelcode.desktop";
const FILE_NAME: &str = "performance.json";

const COMPOSITING_OFF_ENV: (&str, &str) = ("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
const DMABUF_OFF_ENV: (&str, &str) = ("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
const DMABUF_SHM_ENV: (&str, &str) = ("WEBKIT_DMABUF_RENDERER_FORCE_SHM", "1");
/// WebKitGTK 2.54 made `WEBKIT_DISABLE_DMABUF_RENDERER` paint partially and
/// transparently on AMD; forcing SHM is the supported way off DMA-BUF there.
const DMABUF_SHM_MIN: (u32, u32) = (2, 54);
const VBLANK_TIMER_ENV: (&str, &str) = ("WEBKIT_FORCE_VBLANK_TIMER", "1");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PerformancePrefs {
    pub hardware_acceleration: bool,
    pub disable_dmabuf_renderer: bool,
    /// Falls back to the timer when the driver cannot wait on vertical sync.
    pub force_vblank_timer: bool,
}

impl Default for PerformancePrefs {
    fn default() -> Self {
        Self {
            hardware_acceleration: true,
            disable_dmabuf_renderer: false,
            force_vblank_timer: false,
        }
    }
}

/// What the UI needs: the saved values and the ones this process booted with.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerformanceSnapshot {
    pub current: PerformancePrefs,
    pub boot: PerformancePrefs,
}

/// A WebKit switch this process either set or found already set.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppliedSwitch {
    pub key: String,
    pub value: String,
    pub source: AppliedSource,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AppliedSource {
    App,
    Environment,
}

/// The environment the running webview inherited.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenderHostInfo {
    pub session_type: Option<String>,
    pub desktop: Option<String>,
}

static BOOT: OnceLock<PerformancePrefs> = OnceLock::new();
static APPLIED: OnceLock<Vec<AppliedSwitch>> = OnceLock::new();

fn settings_path() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"))
        })?;
    Some(base.join(APP_IDENTIFIER).join(FILE_NAME))
}

fn read(path: &Path) -> PerformancePrefs {
    crate::settings_file::read_json(path)
}

/// The environment variable that disables DMA-BUF for this WebKit version.
fn dmabuf_env_for(version: (u32, u32)) -> (&'static str, &'static str) {
    if version.0 > DMABUF_SHM_MIN.0
        || (version.0 == DMABUF_SHM_MIN.0 && version.1 >= DMABUF_SHM_MIN.1)
    {
        DMABUF_SHM_ENV
    } else {
        DMABUF_OFF_ENV
    }
}

fn webkit_version() -> (u32, u32) {
    // SAFETY: both getters take no arguments, return scalar version numbers
    // and do not touch caller memory or global state.
    unsafe {
        (
            webkit2gtk_sys::webkit_get_major_version(),
            webkit2gtk_sys::webkit_get_minor_version(),
        )
    }
}

/// The environment pairs a saved configuration asks for.
fn env_for(prefs: PerformancePrefs, webkit: (u32, u32)) -> Vec<(&'static str, &'static str)> {
    let mut vars = Vec::new();
    if !prefs.hardware_acceleration {
        vars.push(COMPOSITING_OFF_ENV);
    }
    if prefs.disable_dmabuf_renderer {
        vars.push(dmabuf_env_for(webkit));
    }
    if prefs.force_vblank_timer {
        vars.push(VBLANK_TIMER_ENV);
    }
    vars
}

/// Must run before WebKit builds its first webview. A variable already set by
/// the launcher or the user wins over the saved switch.
pub fn apply_boot_env() {
    let prefs = settings_path().map(|path| read(&path)).unwrap_or_default();
    let mut applied = Vec::new();
    for (key, value) in env_for(prefs, webkit_version()) {
        // A value from the launcher or the user wins, but the UI still
        // reports it so the diagnostics match the process.
        let (value, source) = match std::env::var_os(key) {
            Some(existing) => (
                existing.to_string_lossy().into_owned(),
                AppliedSource::Environment,
            ),
            None => {
                std::env::set_var(key, value);
                (value.to_string(), AppliedSource::App)
            }
        };
        applied.push(AppliedSwitch {
            key: key.to_string(),
            value,
            source,
        });
    }
    let _ = APPLIED.set(applied);
    let _ = BOOT.set(prefs);
}

#[tauri::command]
pub fn performance_applied_env() -> Vec<AppliedSwitch> {
    APPLIED.get().cloned().unwrap_or_default()
}

/// Which display session and desktop the process booted in. The WebKit
/// renderer itself comes from the frontend's WebGL probe.
#[tauri::command]
pub fn render_host_info() -> RenderHostInfo {
    let read = |key: &str| {
        std::env::var(key)
            .ok()
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
    };
    RenderHostInfo {
        session_type: read("XDG_SESSION_TYPE"),
        desktop: read("XDG_CURRENT_DESKTOP").or_else(|| read("DESKTOP_SESSION")),
    }
}

#[tauri::command]
pub fn performance_prefs() -> PerformanceSnapshot {
    let current = settings_path().map(|path| read(&path)).unwrap_or_default();
    let boot = BOOT.get().copied().unwrap_or(current);
    PerformanceSnapshot { current, boot }
}

#[tauri::command]
pub fn set_performance_prefs(prefs: PerformancePrefs, expected: PerformancePrefs) -> AppResult<()> {
    let Some(path) = settings_path() else {
        return Err(AppError::new(
            "No home directory for the performance settings.",
        ));
    };
    crate::settings_file::write_json_if_unchanged(&path, &expected, &prefs)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn defaults_match_the_frontend_contract() {
        // Mirrors PERFORMANCE_DEFAULT in
        // src/features/settings/model/performance.ts.
        let prefs = PerformancePrefs::default();
        assert!(prefs.hardware_acceleration);
        assert!(!prefs.disable_dmabuf_renderer);
        assert!(!prefs.force_vblank_timer);
    }

    fn tmp_dir(tag: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("kernelcode-performance-{tag}-{stamp}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn defaults_leave_both_webview_paths_alone() {
        assert!(env_for(PerformancePrefs::default(), (2, 48)).is_empty());
    }

    #[test]
    fn turning_hardware_acceleration_off_disables_compositing() {
        let prefs = PerformancePrefs {
            hardware_acceleration: false,
            ..PerformancePrefs::default()
        };
        assert_eq!(env_for(prefs, (2, 48)), vec![COMPOSITING_OFF_ENV]);
    }

    #[test]
    fn disabling_dmabuf_maps_to_its_own_variable() {
        let prefs = PerformancePrefs {
            disable_dmabuf_renderer: true,
            ..PerformancePrefs::default()
        };
        assert_eq!(env_for(prefs, (2, 48)), vec![DMABUF_OFF_ENV]);
    }

    #[test]
    fn forcing_the_vblank_timer_maps_to_its_own_variable() {
        let prefs = PerformancePrefs {
            force_vblank_timer: true,
            ..PerformancePrefs::default()
        };
        assert_eq!(env_for(prefs, (2, 48)), vec![VBLANK_TIMER_ENV]);
    }

    #[test]
    fn every_switch_stacks_in_a_stable_order() {
        let prefs = PerformancePrefs {
            hardware_acceleration: false,
            disable_dmabuf_renderer: true,
            force_vblank_timer: true,
        };
        assert_eq!(
            env_for(prefs, (2, 48)),
            vec![COMPOSITING_OFF_ENV, DMABUF_OFF_ENV, VBLANK_TIMER_ENV]
        );
    }

    #[test]
    fn prefs_round_trip_through_the_file() {
        let dir = tmp_dir("round-trip");
        let path = dir.join("performance.json");
        let prefs = PerformancePrefs {
            hardware_acceleration: false,
            disable_dmabuf_renderer: true,
            force_vblank_timer: true,
        };
        crate::settings_file::write_json_atomic(&path, &prefs).unwrap();
        assert_eq!(read(&path), prefs);
        assert!(!path.with_extension("json.tmp").exists());
    }

    #[test]
    fn a_corrupt_file_falls_back_to_defaults() {
        let dir = tmp_dir("corrupt");
        let path = dir.join("performance.json");
        std::fs::write(&path, "{ not json").unwrap();
        assert_eq!(read(&path), PerformancePrefs::default());
    }

    #[test]
    fn a_missing_file_falls_back_to_defaults() {
        let dir = tmp_dir("missing");
        assert_eq!(
            read(&dir.join("performance.json")),
            PerformancePrefs::default()
        );
    }

    #[test]
    fn dmabuf_switch_follows_the_webkit_version() {
        assert_eq!(dmabuf_env_for((2, 48)), DMABUF_OFF_ENV);
        assert_eq!(dmabuf_env_for((2, 53)), DMABUF_OFF_ENV);
        assert_eq!(dmabuf_env_for((2, 54)), DMABUF_SHM_ENV);
        assert_eq!(dmabuf_env_for((3, 0)), DMABUF_SHM_ENV);

        let prefs = PerformancePrefs {
            disable_dmabuf_renderer: true,
            ..PerformancePrefs::default()
        };
        assert_eq!(env_for(prefs, (2, 53)), vec![DMABUF_OFF_ENV]);
        assert_eq!(env_for(prefs, (2, 54)), vec![DMABUF_SHM_ENV]);
    }
}
