# Architecture

This document is the normative contract for layers, bridge placement and the
architecture budget.

## Shape

KernelCode is a Tauri desktop app. The frontend is React 19 + TypeScript under
`src/`, and the Rust host under `src-tauri/` owns the filesystem, Git, SQLite
store and desktop integration.

```
src/
  app/            window shell, workspace state, routing between surfaces
    hooks/        stateful seams extracted from Workspace
    model/        pure workspace logic with tests
    shell/        title bar, sidebar, rails
    ui/           shared workspace surfaces
  features/       product areas, each with model/ data/ ui/ and tests
  integrations/   harness transport (OpenCode HTTP/SSE), events and provider calls
  platform/       browser-to-Tauri adapters (invoke, PTY, clipboard, window)
  instructions/   prompt files injected into specific sessions
  shared/         UI primitives, locale, formatting
  styles/         global CSS and the design tokens
  test/           shared Vitest setup
host/             experimental remote-session host (Node 24)
src-tauri/src/    commands, session store, provider bridge
  commands/       Tauri command groups by domain
  harness/        provider child supervision and loopback HTTP/SSE
  session_store/  session records, migrations and search
  fs/             paths, file operations, Git and GitHub commands
```

## Dependency Rule

Dependencies point inward:

1. `shared/` depends on nothing above it.
2. `features/*/model` and `app/model` hold pure logic and depend only on types.
3. `features/*/data` and `integrations/` may call the Tauri bridge.
4. `ui/` renders state and calls callbacks; it does not reach the bridge
   directly when a hook can own the call.
5. `app/App.tsx` composes the above. It is the outermost layer and nothing may
   import it.

Rule 1 (`shared/` imports nothing above it) is enforced by an ESLint
`no-restricted-imports` boundary in `eslint.config.mjs`. The remaining rules are
enforced by review plus a ratchet: `pnpm run check:boundaries` counts the edges
this document forbids — plus the TypeScript/TSX `z-index` literals above 50 that
bypass `shared/lib/layers.ts` (CSS is checked by hand) — and fails when one grows
past `architecture-budget.json`. The budget only goes down — lowering it after a
refactor is part of the change, raising it needs a deliberate edit in the same
commit. A module that imports upward is a candidate for the
`pnpm run check:boundaries --report` worklist.

An edge count is blind to fan-out: a single adapter can double its consumers
without moving `model-to-bridge`. The ratchet therefore also tracks
`max-model-bridge-fanout`, so widening the blast radius of an adapter fails the
same gate.

The ratchet tracks nine metrics. Current values come from
`pnpm run check:boundaries`; tests count as edges, and type-only imports are
exempt.

| Metric | Budget | Meaning |
|---|---:|---|
| `shared-upward` | 0 | `src/shared/` importing anything above it |
| `model-to-bridge` | 37 | non-type edges from `model/` to `src/platform/tauri/` |
| `model-to-bridge-tests` | 2 | the same edges inside `*.test.ts(x)` |
| `max-model-bridge-fanout` | 24 | importers of the widest single `model`→bridge source |
| `ui-to-bridge` | 114 | non-type edges from `ui/` to the bridge |
| `integrations-to-features` | 23 | `src/integrations/` importing `src/features/` |
| `feature-cycles` | 41 | feature pairs that import each other |
| `raw-z-index-above-50` | 0 | TypeScript/TSX `z-index` literals above 50 outside `layers.ts` |
| `raw-console-calls` | 0 | `console.*` calls outside `shared/lib/log.ts` |

### Where a bridge call goes

A `model` module that calls the bridge has two ways out, and the choice is not
a matter of taste:

- **Move the effect to `data/`** when the call is the module's own API — the
  function that lists, saves or deletes a record. `model/` keeps the types and
  the decisions; `data/` keeps the `invoke`. Importers that only need the
  decisions import `model/`, the ones that perform the effect import `data/`.
- **Inject a port** when pure logic has to trigger an effect in the middle of a
  computation (a save while applying a turn, a shell-out while reducing events).
  The model declares the function it needs and the caller passes it; a `model`
  file never imports `data` or the bridge.

`features/automations` is the reference for the first shape: the scheduling
math stayed in `model/automations.ts`, while `data/automations.ts` and
`data/automationEvents.ts` own the commands and the `listen` subscription.

## The Workspace Problem

`Workspace` in `src/app/App.tsx` is the composition root: roughly 8.5k lines and
42 `useState` hooks as of 2026-11-29 (counts drift; measure with `wc -l` and a
hook grep). It owns sessions, tabs, layout, orchestration, Monos, inbox and
settings. That is one component holding five feature seams.

Phase 1 decomposes it by seam, one extraction per commit, with no behavior
change:

| Seam | Current owner | Target | Status |
|---|---|---|---|
| Provider session sync (delete/archive) | `Workspace` | `hooks/useProviderSessionSync.ts` | done |
| History pin and linked work item | `Workspace` | `hooks/useHistorySessionMutations.ts` | done |
| Delete confirmation dialog | `Workspace` | `hooks/useSessionDeleteDialog.ts` | done |
| Session removal transaction | `Workspace` | `hooks/useSessionRemoval.ts` | done |
| Session launch | `Workspace` | `hooks/useSessionLaunch.ts` | done |
| Session submission | `Workspace` | `hooks/useSessionSubmission.ts` | done |
| Queued message drain | `Workspace` | `hooks/useSessionQueue.ts` | done |
| Tab history and deck navigation | `Workspace` | `hooks/useTabNavigation.ts` | done |
| Pane and tab mutations (split, reorder, move, detach, focus, ratio) | `Workspace` | `hooks/useWorkspacePaneMutations.ts` | done |
| Place session or tab on a pane | `Workspace` | `hooks/useWorkspacePanePlacement.ts` | done |
| Mono view and overview | `Workspace` | `hooks/useMonoWorkspaceView.ts` | done |
| App view navigation (Search, Inbox, Notes, Automations, Settings) | `Workspace` | `hooks/useAppViewNavigation.ts` | done |
| Workspace keyboard and menu shortcuts | `Workspace` | `hooks/useWorkspaceShortcuts.ts` | done |
| File pane close (single/others) | `Workspace` | `hooks/useFilePaneClose.ts` | done |
| Editor navigation target (path, line, token) | `Workspace` | `hooks/useEditorNavigation.ts` | done |
| Quick-open / command palette state | `Workspace` | `hooks/useFilePicker.ts` | done |
| File dirty set and lint counts | `Workspace` | `hooks/useFileEditorStatus.ts` | done |
| Update, release-notes and removal-error notices | `Workspace` | `hooks/useAppNotices.ts` | done |
| Project rail and session sidebar open state | `Workspace` | `hooks/useSidebarRailState.ts` | done |
| In-sidebar file search focus | `Workspace` | `hooks/useFilesSearchState.ts` | done |
| Tabs close (single/selected/others) | `Workspace` | `hooks/useTabsClose.ts` | done |
| Tab lifecycle (clear/every/all, pane, title tab) | `Workspace` | `hooks/useWorkspaceTabLifecycle.ts` | done |
| Tab stack markup (pane trees and Mono panes) | `Workspace` | `ui/WorkspaceTabStack.tsx` | done |
| App view surfaces (Search, Inbox, Notes, Automations, Settings) | `Workspace` | `ui/WorkspaceAppViews.tsx` | done |
| Project terminal dock markup | `Workspace` | `ui/WorkspaceDock.tsx` | done |
| Inset right panel markup | `Workspace` | `ui/WorkspaceRightPanel.tsx` | done |
| Overlay dialogs and notices | `Workspace` | `ui/WorkspaceOverlays.tsx` | done |
| Window shell frame (background, rail, card, footer) | `Workspace` | `ui/WorkspaceFrame.tsx` | done |

Each extraction passes `history`, `sessionsRef` and the callbacks it needs
explicitly. A hook that needs more than eight independent inputs is a sign the
seam mixes two responsibilities. When the inputs already exist as ports of one
transaction, group them by responsibility instead; `SessionRemovalDeps` is the
reference for that shape.

## Interface Sounds

Foley (`@foleyjs/core`) is the sound-design source. The WAVs under
`src-tauri/assets/sounds/` are rendered once from Foley's cues; the desktop app
plays them through `rodio`/CPAL in `src-tauri/src/sound.rs`, so the AppImage
does not depend on WebKitGTK's Web Audio, GStreamer sinks or autoplay policy.
The browser fallback in `src/features/settings/model/sounds.ts` calls Foley
directly for development and tests.

## Boundaries Already Enforced

- `SessionStateStore` is the only session snapshot. Panes subscribe per session
  id, so a text update wakes only the affected consumers.
- `catalog.ts` is the only model-catalog state: models, default, cache and
  probe status. Adapters return a list; `refreshHarnessCatalogs` owns the probe.
- `sessionRemoval` owns the removal transaction: closing tabs, releasing
  orchestration workers, persisting the summary and optionally purging the
  provider.
- `useSessionRemoval` owns the guards, replacement seed and error handling
  around that transaction; the workspace mutation stays behind its port.
- `useSessionDeleteDialog` owns the interactive confirmation and the worktree
  cleanup offer.
- `useSessionLaunch` owns accepting a launched session, placing its tab and
  revealing the project; `SubmitOptions` and `Submit` live in
  `app/model/submission.ts`.
- `useSessionSubmit` owns the submission pipeline: remote delegation, the
  managed gate, draft and attachment preparation, plan and orchestration
  turns, Mono context and the queued-message handoff. Workspace state arrives
  through grouped ports (`state`, `refs`, `flows`, `editing`, `workspace`,
  `helpers`); provider and model helpers are imported directly. The port only
  carries stateful callbacks; the pure decisions live in
  `app/model/submissionFacts.ts`.
- `useSessionQueue` owns the queue sweep and its handlers (delete, edit,
  steer, resume). The dispatching set and the re-run counter live inside the
  hook, so the effect and the actions that unblock it share one owner.
- `useMonoWorkspaceView` owns which Mono is shown, whether its overview is
  open, the overview page, the shown session and document, the activity
  selection and the settings dialog. Hiding the overview drops the session and
  document it was showing, and closing the view forgets the open Mono.
- `useTabNavigation` owns next/previous, slot selection and the visit
  history. Every command ends in `activateTab`; while a Mono covers the
  window it only refocuses the current tab.
- `useWorkspaceNavigation` owns tab activation and visit history.
- `useAppViewNavigation` owns every transition between Search, Inbox, Notes,
  Automations and Settings, including the views restored when Settings closes.
  `Workspace` keeps the booleans and their refs because early effects read them
  before the hook can be called.
- `useIdleSessionDetach` owns dropping idle sessions after a switch paints.
- `useSleepInhibitor` mirrors the busy sessions into the host; `power.rs`
  serializes the sends, ignores duplicate sets, recovers poisoned locks and takes
  a fresh logind inhibitor after resume.
- `useTranscriptScrollEngine` owns the transcript viewport: pinning to the end, releasing on input, rest reconcile, jump-to-bottom and the prompt rise. History windowing, turn motion and selection stay in `AgentTranscript`.
- `useTranscriptHistory` owns the opening page, paging older turns in above the viewport, the prepend anchor and trimming history once the reader follows the end again.
- `LaunchedSessions` renders the cards for the sessions a Mono turn launched, with their live status and open action.
- `AgentTranscriptProps` holds the transcript’s public surface, so the turn view can read it without importing the window.
- `TranscriptTurn` renders one turn (prompt, work fold, blocks, launches and footer) from a view object owned by the window.
- `SessionTreeItem` owns a session row, its rename form and the rail of sessions it started; `Sidebar` keeps the list, filters and panes.
- `useSidebarSessionSelection` owns click/shift/ctrl selection, the anchor across pages and clearing on Escape or an outside pointer.
- `useTitleTabs` projects workspace tabs, inset app views and Mono tabs into the title strip, including the lone blank tab kept underneath a view.
- `SidebarPanes` owns the explorer, source control, commit graph and task panes; `Sidebar` only picks which one is active.
- `SidebarWorkspaceHeader` owns the project/worktree switcher row and its search action.
- `SidebarSessionGroups` owns the pinned/reminders groups and folder groups, including their drop indicators and add-session action.
- `useSidebarSessionFolders` owns folder load/subscription, remote shell-id migration, pruning and the reset when the project changes.
- `useSidebarListEffects` owns the list reset, the load-more sentinel and clearing search/filters when the sessions tab closes.
- `SidebarTabs` owns the sidebar tab strip, shared by the rail header and the compact shell.
- `SidebarSessionStates` owns the missing-project panel and the list’s blank/error/empty placeholders.
- `SidebarSessionList` owns the list body: group/folder dispatch, loose rows, age labels and the load-more sentinel.
- `SidebarRails` mounts the compact rail and the full project rail with the shared navigation surface.
- `SidebarHeader` owns the rail/inset header, the compact drag strip, project picker and tab strip.
- `SidebarFooter` owns live agents, the update notice, the settings action and the project spaces bar.
- `SidebarOverlays` owns the inbox/session/folder/filter menus and the link-work-item dialog.
- `SlidingMenuList` owns the positioned list and pointer intent for the sliding highlight; the composer pickers, project/workspace pickers, searchable selects and source-control pickers use it.
- `buildSessionMenuItems` owns the session context menu’s order, labels, folder checks and disabled states.
- `useSidebarMenuActions` owns the session/folder menu picks: pin, reminder, archive, delete, folder membership and colors.

## Rules for the Next Extractions

1. Structural commits carry no behavior change and no optimization.
2. One seam per commit; the suite is green between commits.
3. Pure decisions move to `model/` with tests. Hooks own state, effects and
   bridge calls.
4. The hook takes its inputs explicitly; no reach into `Workspace` internals.
5. A new hook starts with tests for the behavior it took over. The existing
   provider-sync test file is the template.

## Where the Data Lives

- `kernelcode.db` in the app data directory — sessions, transcripts and the
  per-window workspace snapshots. It never sits inside a project.
- `<app data>/attachments/` — pasted blobs for sessions without a local
  project folder (remote projects and notes).
- `<project>/.kernelcode/attachments/` — pasted blobs for a session whose
  workspace is the project itself. The host adds `.kernelcode/` to
  `.git/info/exclude` when it writes there and prunes copies older than a day,
  so the agent can read the file without the folder reaching Git.

## Known Limits

- `App.tsx` still holds the composition root and the remaining seams. Line
  count drops per extraction; it does not become a small file by the end. The
  goal is one owner per seam, not an empty component.
- CI is defined in `.github/workflows/ci.yml`. Run `pnpm run check:all` locally
  before pushing so a failing seam is caught before CI.
- The render baseline is still missing, so no extraction claims a performance
  win. Numbers come after the seams are separated.
