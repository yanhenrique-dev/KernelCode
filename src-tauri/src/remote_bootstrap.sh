set -eu
umask 077
BASE="$HOME/.kernelcode-host"
ENTRY="$BASE/bin/kernelcode-host"
VERSION=@@VERSION@@
RELEASE=@@RELEASE@@
EXISTED=0
[ -x "$ENTRY" ] && EXISTED=1
FORCE_UPGRADE=${KERNELCODE_HOST_FORCE_UPGRADE:-0}
HOST_PORT=${KERNELCODE_HOST_PORT:-3774}

if [ ! -x "$ENTRY" ] || [ "$FORCE_UPGRADE" = 1 ]; then
  case "$(uname -s)" in Linux) OS=linux ;; *) echo 'KernelCode Host requires a Linux host.' >&2; exit 1 ;; esac
  case "$(uname -m)" in arm64|aarch64) ARCH=arm64 ;; x86_64|amd64) ARCH=x64 ;; *) echo 'Unsupported host architecture.' >&2; exit 1 ;; esac
  FILE="kernelcode-host-$OS-$ARCH.tar.gz"
  mkdir -p "$BASE/runtime" "$BASE/bin"
  TMP=$(mktemp -d "$BASE/runtime/.install.XXXXXXXX")
  trap 'rm -rf "$TMP"' EXIT
  trap 'exit 130' HUP INT TERM
  if command -v curl >/dev/null 2>&1; then
    curl --proto '=https' --proto-redir '=https' -fLsS --connect-timeout 15 --max-time 180 "$RELEASE/$FILE" -o "$TMP/$FILE"
  elif command -v wget >/dev/null 2>&1; then
    wget --https-only --timeout=180 -q -O "$TMP/$FILE" "$RELEASE/$FILE"
  else
    echo 'Install curl or wget on this host and reconnect.' >&2; exit 1
  fi
  if command -v curl >/dev/null 2>&1; then
    curl --proto '=https' --proto-redir '=https' -fLsS --connect-timeout 15 --max-time 180 "$RELEASE/$FILE.sha256" -o "$TMP/checksum"
  else
    wget --https-only --timeout=180 -q -O "$TMP/checksum" "$RELEASE/$FILE.sha256"
  fi
  EXPECTED=$(awk 'NR == 1 {print $1}' "$TMP/checksum")
  case "$EXPECTED" in *[!0-9a-f]*|'') echo 'Invalid host package checksum.' >&2; exit 1 ;; esac
  [ "${#EXPECTED}" -eq 64 ] || exit 1
  if command -v shasum >/dev/null 2>&1; then
    ACTUAL=$(shasum -a 256 "$TMP/$FILE" | awk '{print $1}')
  elif command -v sha256sum >/dev/null 2>&1; then
    ACTUAL=$(sha256sum "$TMP/$FILE" | awk '{print $1}')
  else
    echo 'Install shasum or sha256sum on this host and reconnect.' >&2; exit 1
  fi
  [ "$EXPECTED" = "$ACTUAL" ] || { echo 'KernelCode Host package checksum mismatch.' >&2; exit 1; }
  mkdir "$TMP/unpacked"
  tar -xzf "$TMP/$FILE" -C "$TMP/unpacked"
  [ "$("$TMP/unpacked/kernelcode-host" --version)" = "$VERSION" ] || { echo 'KernelCode Host version mismatch.' >&2; exit 1; }
  DEST="$BASE/runtime/$VERSION-$OS-$ARCH-$(basename "$TMP")"
  # Concurrent installations never replace a directory used by a running host.
  mv "$TMP/unpacked" "$DEST"
  [ "$("$DEST/kernelcode-host" --version)" = "$VERSION" ] || exit 1
  # Keep a real wrapper (rather than a symlink): it resolves the packaged Node
  # relative to the versioned executable, not this bin directory.
  printf '%s\n' "$DEST" > "$TMP/runtime-path"
  mv "$TMP/runtime-path" "$BASE/runtime-path"
  cat > "$TMP/launcher" <<SH
#!/bin/sh
set -eu
BASE=\$(CDPATH= cd -- "\$(dirname -- "\$0")/.." && pwd)
RUNTIME=\$(cat "\$BASE/runtime-path")
exec "\$RUNTIME/kernelcode-host" "\$@"
SH
  chmod 700 "$TMP/launcher"
  mv "$TMP/launcher" "$ENTRY"
fi

if [ "$EXISTED" = 1 ] && [ "$FORCE_UPGRADE" = 1 ]; then
  "$ENTRY" service uninstall >/dev/null
fi
"$ENTRY" service install --port "$HOST_PORT" >/dev/null
"$ENTRY" connection-info
