<p align="center">
  <img src="public/kernelcode.png" alt="KernelCode" width="88" />
</p>

<h1 align="center">KernelCode</h1>

<p align="center">
  <strong>A desktop GUI for OpenCode sessions on Linux.</strong>
</p>

<p align="center">
  <code>v0.21.1</code> · Linux x86_64 · English + PT-BR interface · English docs
</p>

<p align="center">
  <img width="1600" alt="KernelCode in the dark theme: the project sidebar, the empty session state, and the composer" src="assets/appearance-dark.png" />
</p>

KernelCode turns agent sessions into tabs. The composer is the input, the transcript is the workspace, and each tab is an independent session. KernelCode runs the OpenCode CLI you already installed and logged in to. It does not sell tokens.

The interface ships in English and Brazilian Portuguese and follows the operating system language; the documentation is in English.

## Status

| Item | Current state |
| --- | --- |
| Version | 0.21.1 |
| Platform | Linux x86_64 |
| Runtime | OpenCode CLI |
| OpenCode | v2 required for OpenCode sessions (2.1.0 minimum, 2.4.2 tested) |
| Interface | English and Brazilian Portuguese (PT-BR) |
| Packages | `.deb`, `.rpm`, AppImage |
| Repository | [github.com/yanhenrique-dev/KernelCode](https://github.com/yanhenrique-dev/KernelCode) |
| Maturity | Early. Monos and remote sessions are experimental. |

## Features

- **Sessions as tabs.** Open several conversations in one window and split panes to compare work side by side.
- **OpenCode runtime.** OpenCode v2 is the agent runtime; choose its model and defaults in Settings → Providers.
- **Usage limits.** The usage chip in the footer shows the OpenCode 5-hour, weekly, and monthly allowances and their reset countdowns.
- **Project workspace.** Keep sessions organized by project, browse files, and review changes without leaving the app.
- **Git worktrees.** Give parallel tasks their own checkout and switch between them.
- **Editor and terminal.** Inspect diffs, edit files, and run commands in the same workspace.
- **`/operator` access.** Start a message with `/operator` to let an agent open sessions, manage worktrees, and read notes.
- **Monos.** Experimental agents that keep memory and run scheduled tasks across projects.
- **Linux glass.** Optional window glass with KWin background blur on Wayland.

## Appearance

KernelCode follows the system theme by default. Settings → Appearance has light and dark palettes, accent and tint controls, workspace themes, window glass on Wayland, and a chat background that can use your own image.

| Light | Chat background | Custom background |
| :-: | :-: | :-: |
| <img src="assets/appearance-light.png" alt="Light theme with the project sidebar, the new session composer, and the usage footer" /> | <img src="assets/appearance-background.jpg" alt="Chat background with a blurred field behind the new session composer" /> | <img src="assets/appearance-custom.png" alt="Custom purple chat background behind the new session composer" /> |

The full set of options — translucency, workspace palettes, background effects, profiles, and schedules — is in [docs/appearance.md](docs/appearance.md).

## Requirements

- Linux x86_64 on Wayland, with WebKitGTK 4.1 and GTK 3. KernelCode refuses to start without `WAYLAND_DISPLAY`; on X11 set `KERNELCODE_ALLOW_X11=1`.
- If Wayland/EGL breaks on your GPU (black or transparent WebKit content), set `KERNELCODE_ALLOW_X11=1` to run on X11/XWayland instead; clipboard and blur are not guaranteed there.
- [OpenCode](https://opencode.ai) v2 (2.1.0 or newer), installed and signed in. OpenCode v1 is not supported; 2.4.2 is the tested release. Run `opencode auth login` once.
- Node.js 20.19+ (or 22.12+) and Rust 1.98+ to build from source. The exact Rust version is pinned in `rust-toolchain.toml`.

Install OpenCode v2 with `curl -fsSL https://opencode.ai/v2/install | bash`
or `npm i -g @opencode/cli@latest`. The `opencode-ai` npm package is the
unsupported v1 line.

The AppImage uses the host WebKitGTK stack. It does not bundle Ubuntu libraries.

## Install

Clone the repository and build the package from source:

```bash
git clone https://github.com/yanhenrique-dev/KernelCode.git
cd KernelCode
pnpm install
pnpm run build:linux
```

Release packages are attached to GitHub releases when a release is published. If no release is available for your version, build from source with the command above.

`build:linux` writes `.deb` and AppImage bundles to `target/release/bundle/`. On Fedora or Enterprise Linux 10, use `pnpm run build:fedora` for the `.rpm`.

To run an AppImage:

```bash
chmod +x KernelCode_*.AppImage
./KernelCode_*.AppImage
```

Install the host WebKitGTK package first:

| Distribution | Package |
| --- | --- |
| Debian / Ubuntu | `libwebkit2gtk-4.1-0` |
| Fedora / Enterprise Linux 10 | `webkit2gtk4.1` |
| Arch | `webkit2gtk-4.1` |

## Get started

1. Install OpenCode and sign in with `opencode auth login`.
2. Start KernelCode and open a project folder.
3. Choose a model, write a message, and send it. Set the default model in Settings → Providers.
4. Open another session or split the pane to work in parallel.

To let an agent manage KernelCode itself, start the message with `/operator`.

## Build from source

Install the system libraries first — the helpers keep the list in one place:

```bash
pnpm run setup:linux:deb     # Debian/Ubuntu
pnpm run setup:linux:fedora  # Fedora
```

Then install the JavaScript dependencies and start the app:

```bash
pnpm install   # pnpm 12, pinned by packageManager in package.json
pnpm run tauri dev
```

Before you commit, run the full check suite:

```bash
pnpm run check:all
```

`pnpm run check` runs Vitest, `tsc --noEmit`, `cargo fmt`, `cargo clippy`, and `cargo test`. For the browser layout tests, run `pnpm run test:browser` after installing the Playwright browsers.

## Project layout

- `src/` - React frontend, feature modules, and shared UI.
- `src-tauri/` - Rust backend: PTYs, filesystem, Git, sessions, and the native window.
- `public/` - boot splash marks served by the frontend.
- `assets/` - images used by this README and the presentation page.
- `docs/` - guides, the project page, and the Portuguese presentation.
- `scripts/` - build, packaging, and release helpers.

## Contributing

Keep changes focused and run `pnpm run check:all` before committing. Read [CONTRIBUTING.md](CONTRIBUTING.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/TESTING.md](docs/TESTING.md), and [.agents/README.md](.agents/README.md) before your first change.

Open issues and pull requests at [yanhenrique-dev/KernelCode](https://github.com/yanhenrique-dev/KernelCode). Security reports follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Provider names and logos are trademarks of their owners. See [NOTICE](NOTICE).
