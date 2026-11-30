# Testing

## Test Strategy

Vitest runs the frontend suite. TypeScript runs with `strict`, `noUnusedLocals`
and `noUnusedParameters`. ESLint covers `src/**/*.{ts,tsx}`. Rust uses
`cargo fmt --check`, `cargo clippy -D warnings` and `cargo test`; the remote
host has its own build and test suite.

`pnpm run check:all` is the local gate: lint, Vitest and the app type check in
parallel, the test-only type check, Rust format, Clippy, Rust tests, the remote
host build/tests, the version check, the generated Shiki index check, and the
architecture boundaries. `pnpm run test:browser` runs the Playwright fixtures in
Chromium and WebKit; WebKit needs the host packages from
`pnpm exec playwright install-deps`. On hosts where those packages are not
available (for example a rolling Arch distribution that only ships newer ICU,
libxml2 and libjxl sonames), run `pnpm run test:browser:chromium` to verify the
same suite locally; CI covers both projects.

The app type check excludes `*.test.*` and `src/test/**`. `pnpm run check:tests`
type-checks the `src` test tree with `tsconfig.test.json`, so a test cannot keep
importing a type or a module that no longer exists. Host tests and
`tests/browser` are not in a tsconfig yet; `host:build` type-checks the host
sources but excludes `host/**/*.test.ts`.

`.github/workflows/ci.yml` runs lint, coverage, both type checks, Rust, host and
browser jobs, plus the version, generated-index, script-test, boundary and
bundle-budget checks on pushes and pull requests. Run `check:all` before every
push.

## Coverage Floors

`pnpm run test:coverage` runs the suite under V8 coverage with a 30s timeout;
instrumentation slows the heavy editor and arcade tests past the default 5s.
Concurrency tests that poll the session write queue also pass an explicit
`vi.waitFor` budget, because the default 1s is tight when the full suite
saturates the machine. Coverage counts only files loaded by the tests (`all:
false`); untested files stay in the debt ledger instead of dragging the
percentage down. The measurement covers the logic layers (`model/`, `data/`,
`hooks/`, `shared/lib/` and `harness/core/`). UI components are exercised by
`happy-dom` tests and by the browser fixture in `tests/browser`.

Measured on 2026-11-24 with 580 files and 4,558 tests: 83.18% lines, 83.19%
statements, 81.11% branches, 81.32% functions. The suite took 89s under
instrumentation and 65s without it on an idle machine; heavy desktop load
stretches both numbers without changing the result. A 2026-11-29 inventory
found 589 test files under `src/`, 298 of them opting into `happy-dom`, plus 12
host tests and 5 browser specs. Counts drift; treat these as dated snapshots.

Floors: 83% lines and statements, 81% branches, 80% functions. Hot-path modules
carry their own line floors: `src/app` 72, `src/features/sessions` 81,
`src/features/workspace` 87, `src/integrations/harness` 65, `src/shared` 94.

The previous 80/78/70 floors were raised after adding characterization tests
for folders, remote connection state, appearance, agent-app helpers and terminal
layout. The coverage denominator remains the logic layers only; provider
implementation (`opencode.ts`) stays outside it.

## Full-app browser fixture

`tests/browser/app.html` boots the real `src/main.tsx` with
`tests/browser/appBootstrap.ts` standing in for the Rust side. The benchmark
Vite mode points `@tauri-apps/api/core` at `tests/browser/tauriFixture.ts`,
which routes every command through `window.workspaceInvoke`; the bootstrap
answers the boot commands and records anything unhandled in
`window.appHarness.unhandled`, so a spec fails when the fixture misses a
command.

Open `/tests/browser/app.html` for a fresh workspace, or `?project=e2e` to seed
`/tmp/kernelcode-e2e`. Add a command to the `EMPTY` map only when a flow needs
it; an unhandled command is a fixture gap, not a reason to return null.

## Safety Net Map

| Module | Pinned behaviors | Test files | Gaps |
|---|---|---|---|
| `src/features/sessions/model` | session state, transcript activity, streaming measurements | 60+ tests | none known |
| `src/integrations/harness/core` | event application, adapters, protocols | 40+ tests | live provider paths skipped |
| `src/features/workspace/model` | tabs, panes, layout, snapshots | 30+ tests | none known |
| `src/app/hooks` | navigation, idle detach, mono habits, sleep inhibitor | hook tests | `Workspace` itself untested |
| `src-tauri/src/session_store/` | migrations, upserts, records, reload, kill -9, search, workspace state, orchestration | Rust tests | 10k-session scale |
| `src-tauri/src/fs/` | paths, file commands, Git/GitHub operations, listing | Rust tests | timeout/cancel paths |
| `tests/browser/app.spec.ts` | shell boot, project rail, settings, inbox, notes, search | full app with mocked `invoke` | live harness turns and terminal |
| `tests/browser/transcript-virtual.spec.ts` | transcript virtualization and scrolling | real WebKit/Chromium layout | provider streaming |
| `tests/browser/transcript-performance.spec.ts` | transcript pacing and paint cost | real browser timing | absolute budgets |
| `tests/browser/fullscreen-chrome.spec.ts` | fullscreen window chrome | real browser layout | native window manager |
| `tests/browser/chat-bg-preview.spec.ts` | chat background preview | real browser CSS | live settings persistence |

## Characterization Backlog

- [ ] `Workspace` in `src/app/App.tsx` (high risk, Phase 1)
- [ ] `AgentTranscript` scroll and pacing (high risk, Phase 2)
- [ ] `Sidebar` subscriptions and selection (medium risk, Phase 2)
- [x] Full-app Playwright fixture with mocked `invoke` (high value, Phase 0)
- [x] Coverage report for the modules above (Phase 0)

## CI Gates

| Gate | Command | Status |
|---|---|---|
| Lint | `pnpm run lint` | local and CI |
| Types and unit tests | `pnpm run check:web` | local and CI |
| Test-only types | `pnpm run check:tests` | local and CI |
| Coverage floors | `pnpm run test:coverage` | local and CI |
| Rust format, Clippy and tests | `pnpm run check:rust` | local and CI |
| Remote host build and tests | `pnpm run check:host` | local and CI |
| Version consistency | `pnpm run check:docs` | local and CI |
| Generated Shiki index | `pnpm run check:generated` | local and CI |
| Bundle budget | `pnpm run budget:bundle` | local and CI |
| Architecture ratchet | `pnpm run check:boundaries` | local and CI |
| Pipeline script tests | `pnpm run test:scripts` | local and CI |
| Browser fixtures | `pnpm run test:browser` | CI; local when WebKit packages exist |
| Perf budgets | `pnpm run perf:report` | diagnostic only; budgets planned |
| Remote CI | `.github/workflows/ci.yml` | configured; runs on pushes to `main`, pull requests and manual dispatch |
