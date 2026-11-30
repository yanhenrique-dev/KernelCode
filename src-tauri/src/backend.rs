//! Graphics backend selection. KernelCode targets Wayland: without
//! `WAYLAND_DISPLAY` it refuses to start instead of silently landing on X11,
//! and an explicit `GDK_BACKEND=x11` is only honored behind the escape hatch.
//!
//! This must run before GTK or WebKit starts any thread, so it stays a plain
//! environment decision with no runtime state.

use std::env;

pub const ALLOW_X11: &str = "KERNELCODE_ALLOW_X11";

/// What boot should do with `GDK_BACKEND`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decision {
    /// No backend was set: pin Wayland.
    SetWayland,
    /// Already Wayland-only: leave it alone.
    KeepWayland,
    /// X11 was requested but is not allowed: pin Wayland and warn.
    OverrideX11,
    /// Some other backend was requested but is not allowed: pin Wayland and warn.
    OverrideBackend,
    /// X11 (or another backend) was explicitly allowed: leave it alone.
    KeepAllowed,
    /// No Wayland session and no escape hatch: exit with an explanation.
    RefuseMissingWayland,
    /// No Wayland session, but the escape hatch is set: let GTK pick.
    AllowMissingWayland,
}

#[derive(Debug, Clone, Copy)]
pub struct BackendEnv<'a> {
    pub wayland_display: Option<&'a str>,
    pub gdk_backend: Option<&'a str>,
    pub allow_x11: Option<&'a str>,
}

impl BackendEnv<'_> {
    fn from_process() -> BackendEnv<'static> {
        // Leaked strings keep the decision signature simple and this runs once.
        fn read(name: &str) -> Option<&'static str> {
            let value = env::var_os(name)?;
            let value = value.to_string_lossy().trim().to_string();
            if value.is_empty() {
                None
            } else {
                Some(Box::leak(value.into_boxed_str()))
            }
        }
        BackendEnv {
            wayland_display: read("WAYLAND_DISPLAY"),
            gdk_backend: read("GDK_BACKEND"),
            allow_x11: read(ALLOW_X11),
        }
    }
}

fn wayland_only(value: &str) -> bool {
    let mut entries = value
        .split(',')
        .map(str::trim)
        .filter(|entry| !entry.is_empty())
        .peekable();
    entries.peek().is_some() && entries.all(|entry| entry.eq_ignore_ascii_case("wayland"))
}

fn requests_x11(value: &str) -> bool {
    value
        .split(',')
        .map(str::trim)
        .any(|entry| entry.eq_ignore_ascii_case("x11"))
}

/// The whole decision table, with no side effects.
pub fn decide_backend(env: BackendEnv<'_>) -> Decision {
    let wayland = env
        .wayland_display
        .map(str::trim)
        .is_some_and(|value| !value.is_empty());
    let allow_x11 = env.allow_x11.map(str::trim) == Some("1");
    let gdk_backend = env
        .gdk_backend
        .map(str::trim)
        .filter(|value| !value.is_empty());

    if !wayland {
        return if allow_x11 {
            Decision::AllowMissingWayland
        } else {
            Decision::RefuseMissingWayland
        };
    }

    let Some(gdk_backend) = gdk_backend else {
        return Decision::SetWayland;
    };
    if wayland_only(gdk_backend) {
        return Decision::KeepWayland;
    }
    if allow_x11 {
        return Decision::KeepAllowed;
    }
    if requests_x11(gdk_backend) {
        Decision::OverrideX11
    } else {
        Decision::OverrideBackend
    }
}

/// Apply the decision before GTK/WebKit initialize.
pub fn apply_boot_env() {
    let env = BackendEnv::from_process();
    match decide_backend(env) {
        Decision::SetWayland => env::set_var("GDK_BACKEND", "wayland"),
        Decision::OverrideX11 | Decision::OverrideBackend => {
            let requested = env.gdk_backend.unwrap_or_default();
            eprintln!(
                "warning: ignoring GDK_BACKEND={requested}; KernelCode forces Wayland. \
                 Set {ALLOW_X11}=1 to keep that backend (X11 is unsupported)."
            );
            env::set_var("GDK_BACKEND", "wayland");
        }
        Decision::RefuseMissingWayland => {
            eprintln!(
                "error: KernelCode requires Wayland, but WAYLAND_DISPLAY is not set.\n\
                 Start it from a Wayland session. X11/XWayland is not supported; to run on \
                 it anyway, set {ALLOW_X11}=1 (clipboard and blur are not guaranteed)."
            );
            std::process::exit(2);
        }
        Decision::KeepWayland | Decision::KeepAllowed | Decision::AllowMissingWayland => {}
    }
}

/// Whether this process talks to a Wayland compositor. Read after
/// [`apply_boot_env`], because that is what pins `GDK_BACKEND`.
pub fn is_wayland() -> bool {
    env::var("GDK_BACKEND")
        .map(|value| wayland_only(&value))
        .unwrap_or_else(|_| env::var_os("WAYLAND_DISPLAY").is_some())
}

/// Window position is meaningless on Wayland: the compositor decides where a
/// surface goes, so restoring coordinates is a no-op that only fights it.
pub fn window_state_flags(wayland: bool) -> tauri_plugin_window_state::StateFlags {
    let mut flags = tauri_plugin_window_state::StateFlags::all();
    if wayland {
        flags.remove(tauri_plugin_window_state::StateFlags::POSITION);
    }
    flags
}

#[cfg(test)]
mod tests {
    use super::*;

    fn decide(
        wayland_display: Option<&str>,
        gdk_backend: Option<&str>,
        allow_x11: Option<&str>,
    ) -> Decision {
        decide_backend(BackendEnv {
            wayland_display,
            gdk_backend,
            allow_x11,
        })
    }

    #[test]
    fn wayland_without_a_backend_is_pinned_to_wayland() {
        assert_eq!(decide(Some("wayland-0"), None, None), Decision::SetWayland);
        assert_eq!(
            decide(Some("wayland-0"), Some("  "), None),
            Decision::SetWayland
        );
    }

    #[test]
    fn an_explicit_wayland_backend_is_kept() {
        assert_eq!(
            decide(Some("wayland-0"), Some("wayland"), None),
            Decision::KeepWayland
        );
        assert_eq!(
            decide(Some("wayland-0"), Some(" WAYLAND , wayland "), None),
            Decision::KeepWayland
        );
    }

    #[test]
    fn x11_is_overridden_unless_the_escape_hatch_is_set() {
        assert_eq!(
            decide(Some("wayland-0"), Some("x11"), None),
            Decision::OverrideX11
        );
        assert_eq!(
            decide(Some("wayland-0"), Some("x11"), Some("0")),
            Decision::OverrideX11
        );
        assert_eq!(
            decide(Some("wayland-0"), Some("x11"), Some("1")),
            Decision::KeepAllowed
        );
    }

    #[test]
    fn a_wayland_then_x11_list_still_counts_as_requesting_x11() {
        assert_eq!(
            decide(Some("wayland-0"), Some("wayland,x11"), None),
            Decision::OverrideX11
        );
        assert_eq!(
            decide(Some("wayland-0"), Some("x11,wayland"), Some("1")),
            Decision::KeepAllowed
        );
    }

    #[test]
    fn another_non_wayland_backend_is_overridden_too() {
        assert_eq!(
            decide(Some("wayland-0"), Some("broadway"), None),
            Decision::OverrideBackend
        );
        assert_eq!(
            decide(Some("wayland-0"), Some("broadway"), Some("1")),
            Decision::KeepAllowed
        );
    }

    #[test]
    fn no_wayland_session_refuses_to_start() {
        assert_eq!(decide(None, None, None), Decision::RefuseMissingWayland);
        assert_eq!(
            decide(Some(""), Some("wayland"), None),
            Decision::RefuseMissingWayland
        );
        assert_eq!(
            decide(None, Some("x11"), None),
            Decision::RefuseMissingWayland
        );
    }

    #[test]
    fn no_wayland_session_with_the_escape_hatch_lets_gtk_choose() {
        assert_eq!(
            decide(None, Some("x11"), Some("1")),
            Decision::AllowMissingWayland
        );
        assert_eq!(decide(None, None, Some("1")), Decision::AllowMissingWayland);
    }

    #[test]
    fn only_the_exact_value_one_opens_the_escape_hatch() {
        assert_eq!(
            decide(None, Some("x11"), Some("true")),
            Decision::RefuseMissingWayland
        );
        assert_eq!(
            decide(Some("wayland-0"), Some("x11"), Some("yes")),
            Decision::OverrideX11
        );
    }

    #[test]
    fn wayland_drops_only_the_saved_position() {
        use tauri_plugin_window_state::StateFlags;
        let wayland = window_state_flags(true);
        assert!(!wayland.contains(StateFlags::POSITION));
        assert!(wayland.contains(StateFlags::SIZE));
        assert!(wayland.contains(StateFlags::MAXIMIZED));
        assert!(wayland.contains(StateFlags::FULLSCREEN));

        assert!(window_state_flags(false).contains(StateFlags::POSITION));
    }
}
