# Build from source

KernelCode ships for Linux only. You need Node.js 20.19+ (or 22.12+) and Rust 1.98+ — the version pinned in `rust-toolchain.toml`. Install and sign in to at least one agent CLI using [provider setup](providers.md).

## Platform prerequisites

Install the standard Tauri prerequisites, including `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`, and `libjavascriptcoregtk-4.1-dev` on Debian/Ubuntu. The setup helpers below install the native dependencies and packaging tools for their distributions.

## Run locally

From the repository root:

```bash
pnpm install
pnpm run tauri dev
```

## Build frontend

`pnpm build` runs the type check and the Vite bundle in parallel and writes
`dist/`. The type check is incremental, so the second build only rechecks files
that changed. Use `pnpm run build:types` or `pnpm run build:bundle` to run one
half alone.

## Release profile

Release builds use the workspace profile in the root `Cargo.toml`: thin LTO, eight codegen units, and stripped symbols. The codegen units let LLVM work in parallel; one unit shaves a little binary size but made a clean release build take about ten minutes on a desktop. Keep the profile in the workspace root, because Cargo ignores `[profile.*]` inside `src-tauri/Cargo.toml`.

Development and test builds keep line tables for workspace code and drop debug
info from dependencies. This keeps `target/` small and links faster.

## Faster local builds

`tauri build` always runs `beforeBuildCommand` (`pnpm run build`), which spends
about 35 seconds rebuilding `dist/` even when no frontend file changed. The
fast scripts below skip that step by overriding `build.beforeBuildCommand` with
an empty value; use them only when `dist/` is already current:

```bash
pnpm run build:linux:bin   # release binary only, no bundle
pnpm run build:linux:fast  # release binary + .deb, no AppImage
pnpm run build:linux:quick # deb + repacked AppImage, no frontend rebuild
```

`build:linux:quick` is the fastest way to produce both Linux packages while
iterating. It also passes `--no-binary-patching`: Tauri otherwise rewrites the
binary once per bundle type, and swapping the bundle type between runs makes
Cargo rebuild it. Updater artifacts are disabled, so patching is not needed.
`build:linux:fast` skips the AppImage path, where linuxdeploy copies WebKitGTK
libraries that `repack-appimage.sh` discards right after. Keep
`pnpm run build:linux` for a release artifact built from a fresh `dist/`.

Rust dependencies dominate a clean build. Keep `target/` between builds and,
if you build from a clean target often, install `sccache` and use:

```bash
pnpm run build:linux:cached
```

The first run fills the cache; later clean builds reuse compiled dependencies.
On a machine with little free RAM, cap parallelism with
`CARGO_BUILD_JOBS=4 pnpm run build:linux`.

The repository links with `mold` through `.cargo/config.toml`. Install it with
the setup helpers below. To use another linker, edit or remove that file and
point Cargo at `lld` in `~/.cargo/config.toml`:

```toml
[target.x86_64-unknown-linux-gnu]
linker = "clang"
rustflags = ["-C", "link-arg=-fuse-ld=lld"]
```

## Ubuntu / Debian packages

On an Ubuntu/Debian workstation, the repository can install the native Tauri prerequisites and build distributable Linux packages directly:

```bash
pnpm run setup:linux:deb
pnpm install --frozen-lockfile
pnpm run build:linux
```

The Linux build emits `.deb` and AppImage bundles under `target/release/bundle/`, in the `deb/` and `appimage/` directories. `build:linux` repacks the AppImage so it uses the host WebKitGTK 4.1 stack instead of bundled Ubuntu libraries. See [Linux installation](install.md) for runtime dependencies and package instructions.

## Fedora / Enterprise Linux packages

On Fedora or Enterprise Linux 10 (registered RHEL, Rocky, Alma, CentOS Stream, Oracle):

```bash
pnpm run setup:linux:fedora
pnpm install --frozen-lockfile
pnpm run build:fedora
```

On EL 10, the setup helper enables EPEL 10 and CRB automatically, since the development packages need CRB. On Oracle Linux it enables `ol10_codeready_builder` and `ol10_developer_EPEL`. Fedora does not need these extra repositories.

The build emits a `.rpm` under `target/release/bundle/rpm/`, installable with:

```bash
sudo dnf install ./target/release/bundle/rpm/KernelCode-*.rpm
```

EL 9 and older are unsupported (`webkit2gtk4.1-devel` only exists in EPEL 10). Build the `.rpm` on Enterprise Linux 10 so it loads on Fedora and EL 10. See [Linux installation](install.md#fedora--enterprise-linux-packages) for package installation and runtime repository setup.

## Tauri configuration

- [src-tauri/tauri.conf.json](../src-tauri/tauri.conf.json) contains the shared application and bundle configuration.
- [src-tauri/tauri.linux.conf.json](../src-tauri/tauri.linux.conf.json) loads automatically for development and builds.

## Updates

The AppImage updater reads `latest.json` from
`https://github.com/yanhenrique-dev/KernelCode/releases/latest/download/latest.json`.
The `Release` workflow publishes the manifest and the signed AppImage for every
tag. `createUpdaterArtifacts` is enabled in both Tauri configs, and
`scripts/repack-appimage.sh` re-signs the image after the repack because the
bytes change.

`.deb` and `.rpm` installs update through apt/dnf; the in-app updater reports
that instead of self-installing.

Prerelease tags are not served by the stable `releases/latest` feed. To trial a
beta, publish `beta/latest.json` to a separate endpoint (the key selected by
[scripts/release-channel.cjs](../scripts/release-channel.cjs)) and point the
beta build at it. Test the download, install and relaunch before publishing a
stable version.

Read [CONTRIBUTING.md](../CONTRIBUTING.md) for contribution guidelines and checks. The experimental remote host has its own [build and packaging instructions](remote-access.md#release-packaging).
