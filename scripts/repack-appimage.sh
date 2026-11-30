#!/usr/bin/env bash
set -euo pipefail

# Repack the Tauri-generated AppImage so it runs against the host's WebKitGTK
# stack instead of the Ubuntu-built copies linuxdeploy bundles.
#
# The bundled WebKitGTK/GLib/GStreamer libraries cannot create an EGL display
# against newer Mesa (EGL_BAD_PARAMETER, then WebKitWebProcess aborts), and any
# partial bundle is internally inconsistent on rolling distros (host
# GStreamer needs newer GLib, host gio needs newer libmount, ...). So the whole
# bundled library tree and the linuxdeploy GTK hook are dropped, and the
# AppImage requires webkit2gtk-4.1 on the host, like the .deb and .rpm do.
#
# This rewrite happens after `tauri build`. Linux currently sets
# bundle.createUpdaterArtifacts to false in tauri.linux.conf.json. If that is
# ever enabled, the .AppImage.sig Tauri writes is for the pre-repack file and
# must be regenerated after this script, or the updater will reject the image.
#
# Usage: scripts/repack-appimage.sh [path/to/KernelCode_x.y.z_amd64.AppImage]

APPIMAGETOOL_VERSION="1.9.1"
APPIMAGETOOL_SHA256="ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0"

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if (( $# > 1 )); then
  echo "Usage: $0 [path/to/AppImage]" >&2
  exit 2
fi

if (( $# == 1 )); then
  appimage="$1"
else
  shopt -s nullglob
  candidates=("$repo_root"/target/release/bundle/appimage/*.AppImage)
  shopt -u nullglob
  if (( ${#candidates[@]} != 1 )); then
    echo "Expected exactly one AppImage under target/release/bundle/appimage, found ${#candidates[@]}" >&2
    exit 1
  fi
  appimage="${candidates[0]}"
fi

if [[ "$(uname -m)" != "x86_64" ]]; then
  echo "repack-appimage.sh only supports x86_64 hosts" >&2
  exit 1
fi

appimage="$(readlink -f "$appimage")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

tools_dir="${XDG_CACHE_HOME:-$HOME/.cache}/kernelcode-build"
appimagetool="$tools_dir/appimagetool-$APPIMAGETOOL_VERSION-x86_64.AppImage"
mkdir -p "$tools_dir"
if [[ ! -f "$appimagetool" ]] || ! sha256sum --quiet -c <<<"$APPIMAGETOOL_SHA256  $appimagetool" 2>/dev/null; then
  curl -fsSL --retry 3 -o "$appimagetool.part" \
    "https://github.com/AppImage/appimagetool/releases/download/$APPIMAGETOOL_VERSION/appimagetool-x86_64.AppImage"
  if ! sha256sum --quiet -c <<<"$APPIMAGETOOL_SHA256  $appimagetool.part"; then
    echo "appimagetool checksum mismatch" >&2
    rm -f "$appimagetool.part"
    exit 1
  fi
  mv "$appimagetool.part" "$appimagetool"
fi
chmod +x "$appimagetool"

chmod +x "$appimage"
# Reuse the exact runtime Tauri shipped, then extract the payload.
offset="$(APPIMAGE_EXTRACT_AND_RUN=1 "$appimage" --appimage-offset | tr -d '[:space:]')"
if ! [[ "$offset" =~ ^[0-9]+$ ]] || (( offset < 65536 )); then
  echo "Could not read AppImage runtime offset from $appimage" >&2
  exit 1
fi
head -c "$offset" "$appimage" > "$work/runtime"
(cd "$work" && APPIMAGE_EXTRACT_AND_RUN=1 "$appimage" --appimage-extract >/dev/null)
appdir="$work/squashfs-root"

if [[ ! -x "$appdir/usr/bin/kernelcode" ]]; then
  echo "Unexpected AppImage layout: usr/bin/kernelcode is missing" >&2
  exit 1
fi

# Drop every bundled library (WebKitGTK, its helper processes, GLib, GTK,
# GStreamer, ...) and the linuxdeploy GTK hook, which may force GDK_BACKEND=x11
# and points GStreamer/GTK/GIO module paths into the bundle.
rm -rf "$appdir/usr/lib" "$appdir/usr/lib64" "$appdir/apprun-hooks" \
  "$appdir/AppRun.wrapped" "$appdir/AppRun"

# Wayland matches a window to its desktop entry by app id, and the app id is
# the bundle identifier (com.kernelcode.desktop). The bundler reuses the deb
# staging, where the hidden template (for the packaged .desktop) produced a
# `KernelCode.desktop` with `NoDisplay=true`, so replace it with the visible
# identifier entry in both spots AppImage looks at: the AppDir root and the
# freedesktop copy. Renaming would instead leave a dangling `NoDisplay` entry.
desktop_entry="$repo_root/src-tauri/linux/com.kernelcode.desktop"
for desktop_dir in "$appdir" "$appdir/usr/share/applications"; do
  rm -f "$desktop_dir/KernelCode.desktop"
done
if [[ ! -f "$desktop_entry" ]]; then
  echo "Missing $desktop_entry" >&2
  exit 1
fi
cp "$desktop_entry" "$appdir/usr/share/applications/com.kernelcode.desktop"
ln -f "$appdir/usr/share/applications/com.kernelcode.desktop" "$appdir/com.kernelcode.desktop"

# AppStream metadata names the app in software centers and file managers.
# appimagetool copies what sits here; the .deb and .rpm install the same file.
metainfo="$repo_root/src-tauri/linux/com.kernelcode.desktop.metainfo.xml"
if [[ ! -f "$metainfo" ]]; then
  echo "Missing $metainfo" >&2
  exit 1
fi
mkdir -p "$appdir/usr/share/metainfo"
# appimagetool 1.9.1 only looks for the legacy name derived from the desktop
# entry (`com.kernelcode`), while the .deb and .rpm install the AppStream name
# (`com.kernelcode.desktop`). Keep one file in the AppImage: two copies of the
# same component would read as a duplicate in software centers.
rm -f "$appdir/usr/share/metainfo/com.kernelcode.desktop.metainfo.xml"
cp "$metainfo" "$appdir/usr/share/metainfo/com.kernelcode.appdata.xml"

cat > "$appdir/AppRun" <<'APPRUN'
#!/bin/sh
# KernelCode AppImage entry point. The AppImage uses the host's WebKitGTK stack.
HERE="$(dirname "$(readlink -f "$0")")"

webkit_ok=
if [ -e /usr/lib/libwebkit2gtk-4.1.so.0 ] ||
   [ -e /usr/lib64/libwebkit2gtk-4.1.so.0 ] ||
   [ -e /usr/lib/x86_64-linux-gnu/libwebkit2gtk-4.1.so.0 ] ||
   [ -e /lib/x86_64-linux-gnu/libwebkit2gtk-4.1.so.0 ]; then
  webkit_ok=1
elif command -v ldconfig >/dev/null 2>&1 &&
     ldconfig -p 2>/dev/null | grep -q 'libwebkit2gtk-4\.1\.so\.0'; then
  webkit_ok=1
fi

if [ -z "$webkit_ok" ]; then
  # Warn rather than exit: NixOS ships ldconfig with an empty cache, and
  # WebKit lives in the Nix store instead of /usr/lib. The dynamic linker
  # still finds it when the package is installed.
  cat >&2 <<'EOF'
KernelCode needs WebKitGTK 4.1 on the host. If startup fails, install it:
  Debian/Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:        sudo dnf install webkit2gtk4.1
  Arch:          sudo pacman -S webkit2gtk-4.1
EOF
fi

# Refuse to start outside a Wayland session: the app has no X11 support, so
# without this the launcher would silently hand GTK an X11/XWayland backend.
# The escape hatch lets the user override at their own risk (blur off).
if [ -z "${KERNELCODE_ALLOW_X11:-}" ]; then
  if [ -z "${WAYLAND_DISPLAY:-}" ]; then
    echo "KernelCode: no Wayland session detected (WAYLAND_DISPLAY is empty)." >&2
    echo "Set KERNELCODE_ALLOW_X11=1 to run on X11 anyway." >&2
    exit 1
  fi
  if [ -z "${GDK_BACKEND:-}" ]; then
    export GDK_BACKEND=wayland
  elif [ "$GDK_BACKEND" != "wayland" ]; then
    # Never hand GTK a backend the app does not support; the escape hatch is
    # the only supported way to keep an explicit X11 choice.
    echo "KernelCode: ignoring the requested GDK backend ($GDK_BACKEND); forcing Wayland." >&2
    echo "Set KERNELCODE_ALLOW_X11=1 to keep that backend (X11 is unsupported)." >&2
    export GDK_BACKEND=wayland
  fi
fi

exec "$HERE/usr/bin/kernelcode" "$@"
APPRUN
chmod +x "$appdir/AppRun"

# Fail loudly if a future bundler or hook reintroduces an X11 forcing switch.
# AppRun pins GDK_BACKEND=wayland itself, so anything not wayland is the tell.
for text_file in "$appdir/AppRun" "$appdir"/*.desktop \
  "$appdir"/usr/share/applications/*.desktop; do
  if [[ -f "$text_file" ]] &&
     grep 'GDK_BACKEND=' "$text_file" | grep -qv 'GDK_BACKEND=wayland'; then
    echo "X11 backend switch reintroduced in ${text_file#"$appdir"/}" >&2
    exit 1
  fi
done

# The bundle identifier entry has to exist for Wayland icon matching.
if [[ ! -f "$appdir/com.kernelcode.desktop" ]] ||
   [[ ! -f "$appdir/usr/share/applications/com.kernelcode.desktop" ]]; then
  echo "Wayland desktop entry com.kernelcode.desktop is missing" >&2
  exit 1
fi

# Fail loudly if a future bundler change ships libraries somewhere else.
leftover="$(find "$appdir" \( -name '*.so' -o -name '*.so.*' \) -print -quit)"
if [[ -n "$leftover" ]]; then
  echo "Bundled shared library still present after repack: ${leftover#"$appdir"/}" >&2
  exit 1
fi

# appimagetool validates the AppStream metadata and the desktop entry it
# embeds. A stale release or a missing icon fails the build here.
(cd "$work" && ARCH=x86_64 APPIMAGE_EXTRACT_AND_RUN=1 "$appimagetool" --appimage-extract-and-run \
  --runtime-file "$work/runtime" "$appdir" "$work/out.AppImage" >/dev/null)

chmod +x "$work/out.AppImage"
mv "$work/out.AppImage" "$appimage"

# Tauri signs the pre-repack image, but the bytes changed. Re-sign the file we
# just wrote when a release key is present; local builds without a key keep
# working and simply have no updater signature.
if [[ -n "${TAURI_SIGNING_PRIVATE_KEY:-}" || -n "${TAURI_SIGNING_PRIVATE_KEY_PATH:-}" ]]; then
  rm -f "$appimage.sig"
  pnpm tauri signer sign "$appimage" >/dev/null
  echo "Signed $appimage"
fi

echo "Repacked $appimage against host WebKitGTK ($(du -h "$appimage" | cut -f1))"
