# Linux compatibility

KernelCode targets Linux desktops with GTK 3 and WebKitGTK 4.1. This page
records what was verified on real hardware, what is expected to work from the
code paths, and where the app falls back.

## Verified environment

| | |
|---|---|
| Distro | Arch-based (CachyOS), kernel 7.3.0-3-cachyos |
| Session | KDE Plasma 6, Wayland |
| GPU | AMD Radeon RX 590 GME, radeonsi, Mesa 26.2.4 |
| Locale | `C.utf8` available, user shell zsh |

Only this environment was exercised end to end. Everything else in the matrix
below describes the code path, not a test result; see
[GNOME Wayland](#gnome-wayland) for the closest untested desktop.

## Matrix

| Area | Status | Notes |
|---|---|---|
| Wayland-only backend | Tested (KDE Wayland) | Boot pins `GDK_BACKEND=wayland` before GTK starts, so no process (app, WebKitWebProcess, askpass) opens an X11 socket. An `strace -f -e trace=connect` run and a `/proc/<pid>/fd` check found no `/tmp/.X11-unix` connection; with `KERNELCODE_ALLOW_X11=1` the app connects as expected, proving the check works both ways. Without `WAYLAND_DISPLAY` the app exits with code 2 and an explanation instead of falling back to X11. |
| Window, tabs, terminal | Tested (KDE Wayland) | Runs against the host WebKitGTK 4.1; the AppImage repack keeps the host stack. Decorations come from the app (drag region plus edge resize handled by tao on Wayland through `xdg_toplevel`). |
| App id and taskbar grouping | Tested (KDE Wayland) | The Wayland app id is `com.kernelcode.desktop` (verified in a `WAYLAND_DEBUG=1` run: `xdg_toplevel.set_app_id("com.kernelcode.desktop")`) and KWin reports the same `resourceClass`/`desktopFile`, so the dock groups the window with the shipped `.desktop`. |
| Restored state | Tested (KDE Wayland) | `tauri-plugin-window-state` runs without `StateFlags::POSITION` on Wayland: the compositor owns window placement, so a stale x/y from an X11 run is ignored; size, maximized and fullscreen still restore. |
| Terminal renderer | Tested | The DOM renderer is used. The WebGL addon was removed after it painted backgrounds without glyphs on WebKitGTK 2.54.2. |
| Reduced effects | Tested | `data-effects` disables blur, spinners and shadows for weak GPUs or compositors. |
| Clipboard text | Tested | Through the WebKit paste path. |
| Clipboard files and images | Tested (KDE Wayland) | `wl-paste` reads the Wayland data-device offer; when it is missing, the GTK3 clipboard reads the same offer on the main thread (works on GNOME too, since GTK talks data-device there). There is no X11 reader: an X clipboard read would open an X connection and race the Wayland clipboard. `arboard` was removed from the dependency tree for this reason. |
| Dark/light theme | Tested (KDE Wayland) | The UI follows `prefers-color-scheme` as WebKitGTK reports it from the desktop. The app does not read `org.freedesktop.appearance` itself, so a desktop that does not feed WebKitGTK's scheme gets the default. |
| Window blur | Tested (KWin) | KWin `ext_background_effect_v1`; on X11 or other compositors the call is a no-op, not an error. |
| Single instance | Tested (KDE Wayland) | `tauri-plugin-single-instance` claims `com.kernelcode.desktop.SingleInstance` on the session bus before anything else registers; a second GUI launch exits and focuses the first window. The `control` and `app` subcommands exit before the GUI runs and are not affected. With `app.enableGTKAppId` true a second launch exits cleanly and the primary keeps its single webview (re-verified after the plugin-first ordering). |
| User shell | Tested (unit) | `$SHELL`, then the passwd shell, must be an executable file and not `nologin`/`false`; the chain ends at `/bin/bash`, then `/bin/sh`. |
| Locale for spawned CLIs | Tested (code) | The app only sets `LANG` when neither `LANG` nor `LC_ALL` is present, and the fallback is `C.UTF-8`, which glibc always provides. |
| Desktop notifications | Code path only | `notify-rust` through the desktop notification service; not exercised in this pass. |
| File dialogs | Code path only | GTK dialogs via xdg-desktop-portal; not exercised in this pass. |
| GNOME Wayland session | Code path only | Same Wayland-only boot, GTK3/WebKitGTK 4.1 stack and `xdg_toplevel` app id as the tested KDE row; no GNOME Shell end-to-end run. See [GNOME Wayland](#gnome-wayland). |
| App id, autostart and sleep inhibition on GNOME | Code path only | Same desktop id, XDG autostart entry and zbus calls (logind, then the screensaver service); the GNOME path was not exercised here. |

## GNOME Wayland

GNOME Shell on Wayland is **not verified**. Nothing below was exercised end to
end on GNOME in this pass. GNOME uses the same code paths as the tested KDE
Wayland environment: the Wayland-only boot pin, GTK3 with the host WebKitGTK
4.1, `xdg_toplevel.set_app_id("com.kernelcode.desktop")`, XDG desktop and
autostart entries, zbus for sleep inhibition (logind first, screensaver
service as fallback) and the GTK3 clipboard fallback when `wl-paste` is
missing. What differs is the shell: KWin-specific blur is a no-op on Mutter,
and the XDG portal and dialog implementations come from GNOME rather than KDE.
Treat the GNOME rows in the matrix as code-path expectations, not test results.

## Known limits

- X11 sessions are not supported and no longer reachable by accident: without
  `WAYLAND_DISPLAY` the app refuses to start, and an outside `GDK_BACKEND=x11`
  is overridden unless `KERNELCODE_ALLOW_X11=1` is set. GNOME, COSMIC,
  Debian/Fedora/NixOS packaging and other GPUs were not tested here. The
  fallbacks above are unit-tested where they can be, but no end-to-end run
  happened outside KDE Wayland on this GPU.
- Fractional scaling in GTK3 is integer-only, so with a fractional scale the
  compositor re-scales the app's surfaces and text can look slightly soft.
  This resolves only with GTK4/WebKitGTK 6, which the app does not use.
- GTK3/WebKitGTK still link `libX11` through the GTK X11 backend and tao/wry
  still vendor `x11`/`gdkx11` wrappers; that is a system-packages link, not an
  X connection. `cargo tree -i x11-dl` shows only tao and wry as consumers.
- The `.desktop` ships with `Keywords=opencode;agent;coding;`. AppStream metadata is installed for
  deb and rpm by `src-tauri/tauri.linux.conf.json`, and the repack step copies
  it into the AppImage as `com.kernelcode.appdata.xml`. Icons ship at 32, 128,
  256 and 512 px.
