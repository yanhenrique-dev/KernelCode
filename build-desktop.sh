#!/usr/bin/env bash
# Gera o bundle desktop do KernelCode e copia os artefatos para builds/.
# Uso: bash build-desktop.sh
set -euo pipefail
cd "$(dirname "$0")"

export PATH="$HOME/.cargo/bin:$PATH"
shopt -s nullglob

mkdir -p builds

echo "==> Gerando .deb e AppImage..."
pnpm run build:linux

echo "==> Copiando artefatos para builds/"
copied=0
for f in target/release/bundle/deb/*.deb target/release/bundle/appimage/*.AppImage target/release/bundle/appimage/*.AppImage.sig; do
  [ -f "$f" ] || continue
  cp -f "$f" builds/
  echo "  -> builds/$(basename "$f")"
  copied=$((copied + 1))
done

if [ "$copied" -eq 0 ]; then
  echo "Nenhum artefato encontrado em target/release/bundle/" >&2
  exit 1
fi

(cd builds && sha256sum *.deb *.AppImage > SHA256SUMS 2>/dev/null || true)
echo "==> Pronto. Artefatos em: $(pwd)/builds"
