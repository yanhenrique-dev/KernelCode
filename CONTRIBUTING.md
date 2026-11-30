# Contributing

KernelCode is an early-stage Linux desktop app. Small, focused changes land faster than large rewrites. Bug reports, tests, and fixes are welcome.

Open issues and pull requests at [yanhenrique-dev/KernelCode](https://github.com/yanhenrique-dev/KernelCode). For security reports, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Get it running

You need Linux x86_64, Node.js 20.19+ (or 22.12+), Rust 1.98 (pinned by `rust-toolchain.toml`), and the OpenCode v2 CLI installed and signed in.

```bash
pnpm install
pnpm run tauri dev
```

## Where things live

- `src/app/` - application composition, startup behavior, window shell, and release/update UI
- `src/features/` - product behavior grouped by feature, with UI, model, data access, hooks, and tests kept together
- `src/integrations/harness/` - the provider-independent harness core and one folder per provider adapter
- `src/platform/tauri/` - browser-to-Tauri adapters for filesystem, PTY, clipboard, and platform behavior
- `src/shared/` - reusable UI, hooks, and small utilities that contain no feature behavior
- `src-tauri/src/` - the Rust side: PTYs, filesystem and Git, session storage, and the native window
- `host/` - the experimental remote-session host

KernelCode ships one harness adapter: OpenCode. The shared lifecycle lives in `src/integrations/harness/core/registry.ts`; each provider folder contains its adapter and protocol translation.

## Before you commit

```bash
pnpm run check:all
```

That runs ESLint, Vitest, `tsc --noEmit`, the test-only type check, `cargo fmt`, `cargo clippy`, Rust tests, the remote-host build/tests, version consistency, the generated Shiki index check, the pipeline script tests, and the architecture ratchet. `pnpm run check` skips lint and the test-only type check, and `pnpm run check:web` / `pnpm run check:rust` run the two halves separately.

For transcript layout and scrolling changes, also run the real-browser tests:

```bash
npx playwright install chromium webkit
pnpm run test:browser
```

After a production build, `pnpm run budget:bundle` checks the initial payload and the largest lazy chunk.

## Pull requests

Keep a PR to one thing, and say what changed and why. Use the [PR template](.github/pull_request_template.md). If a change affects the UI, a before/after screenshot helps.

For changes that move product direction - a new surface, new provider behavior, or a refactor that changes the shape of the app - open an issue first. New provider adapters are not being accepted yet; the OpenCode adapter still needs to converge on the shared lifecycle.

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the dependency rule and the architecture ratchet, [docs/TESTING.md](docs/TESTING.md) for the suite and coverage floors, and [.agents/README.md](.agents/README.md) for the review pipeline.

Be kind: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
