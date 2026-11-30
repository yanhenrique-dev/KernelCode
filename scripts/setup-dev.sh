#!/usr/bin/env bash
# Setup de desenvolvimento do KernelCode (Linux).
# Uso: bash scripts/setup-dev.sh
# Requer root apenas para instalar as dependências de sistema.
set -euo pipefail
cd "$(dirname "$0")/.."

export PATH="$HOME/.cargo/bin:$PATH"

echo "==> Node / pnpm"
node -v
if command -v corepack >/dev/null 2>&1; then
  corepack enable
fi
command -v pnpm >/dev/null 2>&1 || npm i -g pnpm@12.17.0
pnpm --version

echo "==> Rust (toolchain pinado em rust-toolchain.toml)"
if ! command -v rustup >/dev/null 2>&1; then
  curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal -c clippy -c rustfmt
fi
export PATH="$HOME/.cargo/bin:$PATH"
rustc --version

echo "==> Dependencias de sistema (Tauri / WebKitGTK)"
if command -v pacman >/dev/null 2>&1; then
  pacman -S --noconfirm --needed \
    base-devel webkit2gtk-4.1 gtk3 libayatana-appindicator \
    librsvg mold pkgconf
elif command -v apt-get >/dev/null 2>&1; then
  bash scripts/install-linux-deps-debian.sh
elif command -v dnf >/dev/null 2>&1; then
  bash scripts/install-linux-deps-fedora.sh
else
  echo "Distro nao reconhecida; instale webkit2gtk-4.1, gtk3, appindicator e mold manualmente." >&2
fi

echo "==> Dependencias JS"
pnpm install --frozen-lockfile

echo "==> Validacao rapida"
pnpm run build:types
pnpm run lint

echo "==> OK. Ambiente de dev pronto."
