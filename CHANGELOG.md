# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.21.1] - 2026-11-30

### Added

- The AppImage updater checks GitHub Releases (`latest.json`), verifies the
  signature, downloads the new image and relaunches. The release workflow
  publishes the signed AppImage, its `.sig` and the manifest.
- `.deb` and `.rpm` installs keep updating through apt/dnf.

### Fixed

- The AppImage is re-signed after the repack, so the updater accepts the
  published bytes.

## [0.21.0] - 2026-11-30

### Added

- The OpenCode model catalog keeps provider metadata and the picker shows the
  Default / OpenCode and OpenCode Go groups.
- The context usage popover reports cached, reasoning and cache-write tokens,
  with the compact threshold and a "Compact now" action.
- Review skills are installed under `.agents/skills/` and pinned in
  `skills-lock.json`, with third-party notices.

### Changed

- Linux-only build: the Windows and macOS branches, icons and startup paths are
  gone.
- The interface follows the system language, English or Brazilian Portuguese.
- Harness and service resolution deduplicate concurrent probes, and catalog
  checks share one in-flight request.
- Large lists and transcript lookups use maps and sets instead of repeated
  scans; locale formatters are hoisted.
- Automations and sessions saved with a retired runtime mode
  (`workspace-write`, `auto`, `auto-accept-edits`) now load as `supervised`
  instead of silently gaining full access.

### Fixed

- Path traversal in file operations, CRLF injection in HTTP requests,
  prototype pollution in UI lookups and 8-bit ANSI escapes.
- Runtime races and leaks: stale inbox cache, unhandled rejections, listener and
  timer leaks, and `kill(-1)` on process groups.
- Keyboard access: focus is visible on controls that used to appear only on
  hover, decorative icons are hidden from assistive technology, and images
  reserve their dimensions.
- Design system drift: separators use `--color-stroke`, stacking uses `LAYER`,
  and the remaining arbitrary radii, shadows and type sizes are documented for
  a follow-up.

### Removed

- The bundled quality and sandbox OpenCode plugins; the app no longer injects
  them into the OpenCode server.
- The Windows and macOS bundle targets and icons.

## [0.20.99] - 2026-11-29

### Fixed

- Composer toolbar icons are back to the OpenCode harness icon; the Gauge/Bot replacements from 0.20.98 were reverted.

## [0.20.98] - 2026-11-29

### Fixed

- The composer toolbar returns to the layout before the 99f3236 change: per-metric bars and percentages alongside 5h/week/month, 28x28 controls and the 44px field are gone, while the corrected Gauge and Bot icons are kept.

## [0.20.97] - 2026-11-29

### Added

- Mono handoff rule in the prompt (v19), and pasted content shown as `pasted-text.txt`/`image.png` chips in both composers.

### Changed

- Mono personalization popup layout and context-usage popup with a segmented bar and localized token counts.
- Composer toolbar uses Gauge/Bot icons, per-metric mini bars with 70/90 thresholds, a `role=status` loader, 28x28 buttons and a 44px input.

### Fixed

- Managed sandbox plugin v3 narrows a home-wide workspace root to the nested cwd instead of blocking full-access sessions.

## [0.20.96] - 2026-11-29

### Added

- Notes-only agents can be granted a project-scoped token that lists and reads notes in that project.

### Changed

- OpenCode 2.4.2 is the tested target; the provider and install docs describe the captured-traffic coverage and the "newer than tested" warning.

### Fixed

- Segmented settings controls now show a sliding pill that follows the selected option and stays aligned on resize, respecting reduced motion.
- Workspace shortcuts no longer change tabs, panes or terminals while the Inbox is open.
- Revoking a session's notes access removes its CLI grant.
- Disabling DMA-BUF on WebKitGTK 2.54 or newer now forces SHM, avoiding partial and transparent rendering on AMD.
- Notification summaries no longer repeat the app name when the title already equals it.

## [0.20.95] - 2026-11-29

### Fixed

- Notification icons now use 64 px artwork, so banners no longer render with a giant icon.

## [0.20.94] - 2026-11-29

### Fixed

- The sound "Play example" button now plays its cue even when Notifications are turned off.

## [0.20.93] - 2026-11-29

### Fixed

- Fixed the test and lint gates: the dialog hook test now derives its `Options` type via `Parameters<typeof ...>`, and two `prefer-const` findings in the dialog tests were corrected.

## [0.20.92] - 2026-11-29

### Fixed

- All confirmations (quit, reload, closing tabs, deleting) now use the app's own dialog; no native system dialog remains.

## [0.20.91] - 2026-11-29

### Fixed

- Deleting a session or Mono, closing a terminal with a running process, and deleting a background profile now use the app's own dialog instead of the system's native dialog.

## [0.20.90] - 2026-11-29

### Changed

- A new session no longer preselects a hardcoded model (GLM 5) on first run; it now inherits the previous session's model when that model is still in the catalog.

## [0.20.89] - 2026-11-29

### Fixed

- The "Empty chat" and "Chat with messages" wallpaper previews no longer render an empty panel with the effect and image: the image path is now wrapped in `url(...)` when written to the CSS custom property.

## [0.20.88] - 2026-11-28

### Fixed

- The chat wallpaper preview keeps the original image visible while the pixel effect renders, and now applies the point size and brightness cutoff sliders so the preview matches the saved background.

## [0.20.87] - 2026-11-28

### Fixed

- The AppImage registers a visible desktop entry under Development/IDE when no packaged or externally integrated entry already provides one, and leaves existing packaged or integration entries intact instead of duplicating them.

## [0.20.86] - 2026-11-28

### Removed

- Removed the automatic import of the previous application identifier and the old remote host names. Existing KernelCode data and host installations are unaffected.

## [0.20.85] - 2026-11-28

### Added

- Sounds settings now have a volume slider (0–100%, default 50%) and a Play example button that uses the native cue path; the page explains that interface sounds and notification sounds have separate switches.
- Notification banners tint the app mark by state: green for a finished turn, amber for an approval, question or reminder, and red reserved for errors.
- `pnpm run test:browser:chromium` runs the Playwright suite on the one project
  that does not need WebKit's host packages, for local verification on hosts
  where those packages cannot be installed.

### Changed

- Notification cues now follow the Notifications switch: turning notifications off silences the cue as well as the banner, while interface clicks keep following Sounds. A cue is only a fallback when no banner could be shown or the server left the sound to the app.
- Split the Rust harness host into `harness/{resolve,mcp,supervise,http,exec,process}`.
  Resolution, child supervision, loopback HTTP/SSE, probes and orphan reaping
  now live in separate modules; command paths and behavior are unchanged.
- Jira, Linear, GitLab and Azure DevOps now share one HTTP transport
  (`work_item_http`): timeout, redirect policy, auth/status handling, paging
  headers and body caps. Each provider keeps its own messages and parsers.
- Lowered the architecture ratchet `max-model-bridge-fanout` from 55 to 24.
  The appearance, GitHub task and skill models now reach Tauri through small
  ports, so their many importers no longer depend on the bridge.
- Tauri event names live in one registry per side (`src-tauri/src/events.rs`
  and `src/shared/lib/tauriEvents.ts`), with a script test keeping them in
  sync. The event values are unchanged.
- The 272 Tauri commands are now registered through seven domain modules
  (`src-tauri/src/commands/`). A script test checks that every declared
  command is registered and vice versa; the command names are unchanged.
- The remote host protocol contract (methods and workspace commands) lives in
  `src/features/connections/model/protocol.ts`, shared by the desktop client
  and the Node host; script tests keep both dispatch switches in sync.

### Fixed

- The chat background preview renders the effect locally at 512 px instead of inheriting the 2048 px global render, and the Effects tab no longer shows the raw image; changing an effect or slider updates the preview immediately.
- The native cue sink reopens and retries once after a failure instead of staying silent for the rest of the session, and cross-project cue bursts play once.
- Notification clicks can restore a hidden window again: the webview now has
  the `core:window:allow-show` capability. Removed two dead DSH command
  declarations left in the typed bridge, and corrected docs that still
  promised a second runtime or an outdated tested OpenCode version.
- Settings search now finds the autostart and chat rows that were missing
  from its index, skips rows whose controls are not rendered, and scrolls to
  “Your machines” correctly. Appearance reset and archived-session deletion
  now ask for confirmation.
- Preference writes are safer: queued edits before the first load are all
  applied, `performance.json` and `power.json` use compare-and-swap so two
  windows cannot overwrite each other, reminder delivery preferences persist
  in SQLite instead of depending on a mounted window, settings savers reject
  values their loaders would discard, and Power/Performance controls stay
  disabled until their saved values load.
- Settings switches now share one `Switch` with a visible keyboard focus ring;
  arrow keys move both selection and focus in segmented controls.
- Failed `localStorage` writes are reported in Settings instead of being
  silently dropped, and common settings rows are searchable with Portuguese
  keywords.
- The model picker's compact switch uses the shared control; characterization
  tests cover the archived-conversation delete confirmation, the chat toggles
  and the General and Providers pages. Notification category switches now use
  the shared control too.
- Chat background now has a single source of truth: the v1 document. The old
  localStorage keys are no longer read at all and are deleted when encountered;
  a future-version document is never downgraded. Downgrading KernelCode will
  not retain the chat background settings.
- The virtual-transcript browser test now polls for the revealed turn in the
  DOM and reissues the command while waiting, instead of assuming a successful
  command means the turn is mounted. Its full-suite run no longer flakes under
  load.

### Removed

- DeepSeek Harness (DSH) support: the provider adapter, its CLI/version/probe
  commands, profile and MCP overlay generation, settings panels, assets and
  locale strings are gone. OpenCode v2 is now the only agent runtime. Sessions
  written by the old runtime stay on disk but are hidden from the picker and
  cannot be reopened as OpenCode threads.

## [0.20.84] - 2026-11-24

### Changed

- The message list no longer scans the whole transcript on every stream
  flush: seen-block bookkeeping touches only the tail, the active turn is
  found from the end, and the user-turn count is incremental. Historical
  turns are memoized, so a 20-turn fixture repaints 2 turns per live update
  instead of 20.

## [0.20.83] - 2026-11-23

### Added

- The OpenCode Go usage chip now appears on DeepSeek Harness sessions whose
  model route is `opencode-go`, read from the same local OpenCode service as
  the OpenCode harness. The DSH SDK exposes token usage but not the Go
  subscription windows, so the chip stays hidden without that service.

## [0.20.82] - 2026-11-23

### Added

- A settled task card can be dismissed from the transcript; the card and its
  composer dock reminder disappear. The harness-side todo list is untouched.

### Fixed

- A completed turn with no assistant text now shows a notice instead of
  leaving only the timer and an empty answer area.

### Changed

- The admitted follow-up label explains that the DeepSeek Harness SDK cannot
  edit or remove a prompt after admission.

## [0.20.81] - 2026-11-23

### Fixed

- Changing the access mode on a live DeepSeek Harness session now applies
  the permission preset immediately (native `/permission`) instead of
  waiting for the next turn.

## [0.20.80] - 2026-11-23

### Added

- DeepSeek Harness MCP servers can be managed from Settings → DeepSeek
  Harness (stdio or streamable-http). KernelCode writes its own profile
  config and injects the servers into the generated overlay; the Web
  profile's servers remain the fallback until that config exists.

### Fixed

- Deleting a DeepSeek Harness conversation now also removes the stored DSH
  session after the confirmation instead of leaving it in the DSH store.

## [0.20.79] - 2026-11-23

### Fixed

- Goal pause, resume and clear now run as native harness commands from the
  goal card and the `/goal` composer pill: no user message, no assistant
  turn, and a clear lands even while the goal's turn is running. The native
  command lane reconnects a parked session before sending.

## [0.20.78] - 2026-11-23

### Fixed

- Working-time labels now roll over into hours: a 73m 8s turn reads
  `1h 13m` instead of counting minutes past 59. The transcript status, live
  agents, tasks and habits share one elapsed formatter.

## [0.20.77] - 2026-11-23

### Fixed

- DeepSeek Harness subagents now show their trail and final answer on the
  spawn row. The child session events (messages, tool calls and results) are
  folded into the parent run instead of being dropped, and
  `subagent.finished` carries the child's last assistant message. The SDK
  still does not allow resuming a child session as a separate chat.

## [0.20.76] - 2026-11-23

### Fixed

- A follow-up typed during a DeepSeek Harness turn is now admitted into the
  harness's own prompt queue immediately instead of waiting in KernelCode's
  local queue. The queued row stays visible until the harness commits the
  message and then moves into the transcript at the turn it starts; the SDK
  has no per-prompt removal, so an admitted follow-up cannot be cancelled
  alone.

## [0.20.75] - 2026-11-23

### Fixed

- The composer shows the friendly model name from the moment a conversation
  opens: the provider-prefixed stand-in (`opencode-Go/…`) no longer leaks
  before the live catalog answers.
- DeepSeek Harness runtime messages (session lost, idle and command timeouts,
  invalid model, unsupported version, process exit) follow the interface
  language and no longer expose protocol method names.
- Unknown DeepSeek Harness tools render as readable words instead of raw
  snake_case names, and the harness fallback title no longer competes with the
  generated session title.
- The provider connection strip reports a failed probe without repeating
  "não foi possível" in the Portuguese reason.

## [0.20.74] - 2026-11-23

### Added

- The first launch creates `~/Desktop` when the account has no Desktop
  directory, so a minimal Linux profile gets the conventional folder without
  any setup step.
- DeepSeek Harness sessions now inherit the MCP servers configured in the DSH
  Web profile, so the agent reaches the same tools inside KernelCode.
- Session titles, commit messages, pull request text and branch names are
  generated through DeepSeek Harness when it is the active harness. The run is
  a disposable DSH session on the picker's default model and is removed before
  it can appear in the DSH store.

### Fixed

- A DeepSeek Harness session held by another DSH client now says so instead
  of surfacing the raw write-handle protocol error.
- Changes to the DSH Web model, MCP or permission configuration now reach the
  next catalog probe or session without restarting KernelCode; a session that
  is already running keeps the profile it booted with.
- A background job read shows the job's own command label instead of the
  `job_output` tool name.
- DeepSeek Harness "Workspace write" no longer asks before every command and
  file change: the generated profile overlay defines a preset with the
  workspace sandbox and approvals off, while "Supervised" keeps asking and
  "Full access" remains the only mode that leaves the workspace.
- Opening KernelCode no longer reports DeepSeek Harness as unreachable while
  its first model-catalog probe is still starting: the probe has a cold-start
  deadline, retries a transient failure before reporting it, and keeps the
  saved catalog in the picker until the live one lands.
- DeepSeek Harness sessions now apply the selected access preset on every
  connection and before each turn, and a mode change writes the new preset
  instead of respawning; a previous `danger-full-access` grant can no longer
  survive a downgrade.
- The ACP catalog probe and ephemeral habit runs now remove their DSH session
  files; the cleanup command accepts the ACP UUID form instead of refusing it.
- Parallel DeepSeek Harness subagents now keep their steps and status on the
  spawn row they belong to.
- A task list now settles with the turn that wrote it: the card reports
  "Turn ended" even while a later turn runs, an `in_progress` item stops
  spinning once its turn is over, and Continue stays disabled until the
  session is idle.
- DeepSeek Harness turns now complete through `session/wait`, so goal rounds
  and managed subagents keep the chat busy instead of reporting idle at the
  first `turn/end`.
- DeepSeek Harness background jobs now come from `job/registered` and
  `job/settled`, so they appear in the background line and keep the session
  alive while they run.
- A DeepSeek Harness turn that ends at the output limit or is blocked now
  says so instead of reading as completed.
- DeepSeek Harness approvals no longer offer "Always allow"; the SDK only
  grants one operation, so the inline card matches the toast.
- The DeepSeek Harness goal card now shares the docked composer's gutter and
  its phase label follows the interface language.
- The recorded-changes card waits for an active goal or background command,
  with a one-line bounded label for each background job.

## [0.20.73] - 2026-11-21

### Fixed

- Recovering from an attachment the provider rejected now finds the preceding
  user turn even when 2.3.2 omits `parentID`, instead of leaving the session
  stuck.
- Session titles, commit messages, pull request content and branch names use
  the stateless text-generation route, so they no longer create, stream and
  delete a temporary OpenCode session.
- `PATCH /session/{id}` is treated as the 204 write it is instead of being
  typed as a returned session document.
- The "newer than tested" warning uses the running service's version when one
  is available, falling back to the CLI only when the service has no version.

### Added

- A captured 2.3.2 simple-turn fixture now replays a real reasoning/text turn,
  tool-free step and execution terminal through the client.

## [0.20.72] - 2026-11-21

### Fixed

- Selecting a different model in another OpenCode client now clears the
  previous model's context-window reading, so the meter cannot show the old
  window until the next turn reports a new one.

### Added

- A captured OpenCode 2.3.2 fixture now replays the real session lifecycle,
  model/agent selection, archive and delete frames through the client.

## [0.20.71] - 2026-11-20

### Fixed

- OpenCode 2.3.2 messages now expose their model from the nested `model`
  field, so a reopened session keeps the correct context-window reading.
- Model and agent selections made in another OpenCode client are now applied
  to the KernelCode session instead of being dropped as echoes.
- Shell history polling reads only the newest message page instead of walking
  the whole session every three seconds, and reconnect recovery uses the same
  bounded tail read.

### Changed

- OpenCode 2.3.2 is the tested line. Targeted tests cover cursor-paginated
  messages, typed model metadata, external model/agent selection and the
  service/config shapes; the full turn-event replay fixtures remain 2.1.4.

## [0.20.70] - 2026-11-20

### Fixed

- A session's explicit reasoning effort now survives switching back to its
  model. The last globally chosen effort was being merged after the session's
  own setting, so returning to a model reset Max to the catalog default High.
  The picker now saves the choice with the session immediately instead of
  waiting for the autosave debounce.

## [0.20.69] - 2026-11-20

### Fixed

- OpenCode v2 sessions now read the complete message timeline in chronological
  order, following the server's cursor through every page. A reconnect no
  longer rebuilds an old turn from the newest page, and shell history and
  context estimates no longer read the transcript backwards.
- A session with a background command still running is no longer detached and
  aborted when its tab is closed or the user switches away. The session stays
  attached until the command exits, so its follow-up turn is not lost.

## [0.20.68] - 2026-11-20

### Added

- HTML files open as rendered pages in the workspace file pane, with a
  Preview/Source toggle. Its relative CSS, scripts and images load from the
  file's own folder through a short-lived, token-scoped URL. The page runs in a
  sandboxed frame that follows the app theme, cannot fetch data and cannot reach
  KernelCode. Settings → Chat has a switch to turn the preview off, opening
  `.html` files as text again.

### Fixed

- Ctrl+Z in the composer now undoes slash-command, mention, mode, quote and
  other programmatic insertions instead of doing nothing. Those edits preserve
  the native undo history, and a parent draft echo no longer rewrites a focused
  composer.

## [0.20.67] - 2026-11-20

### Fixed

- The pull request merge-method menu now uses the app's sliding highlight,
  with breathing room between the three methods, and arrow keys plus Enter
  move and pick an option.

## [0.20.66] - 2026-11-20

### Fixed

- The model, runtime-access and working-directory chevrons now animate their
  180° turn when the popover opens or closes, matching the Settings selects
  instead of snapping while the menu slides. Reduced-motion settings skip the
  transition.

## [0.20.65] - 2026-11-20

### Fixed

- Opening the Inbox now marks the newest item it auto-opens as read, so the
  unread dot clears without a second click.
- Pull request controls (merge, draft, ready, close and reopen) are hidden
  when the signed-in GitHub account has only read or triage permission on the
  repository, instead of letting the action fail after confirmation.

## [0.20.64] - 2026-11-20

### Changed

- The answer card shows the full question prompt instead of only its short
  header, hides the redundant count for a single question, and no longer
  repeats the question icon already present on the tool row.

### Fixed

- A question call that forms a one-step activity group no longer shows the
  generic phase icon beside its own question icon.

## [0.20.63] - 2026-11-20

### Added

- Chosen answers now render as a card in the transcript: one line per
  question, the selected options as chips, free text, and a skipped marker,
  instead of a single compact capsule row.

### Fixed

- The Discord identity card has breathing room above it and no longer sits
  flush against the section description.
- The sidebar's title-particle animation no longer restarts while a sweep is
  in flight when the harness sends a placeholder followed by the generated
  session name.

## [0.20.62] - 2026-11-20

### Fixed

- Question answers now render under the question row in the folded work trail.
  The action capsules had been squeezed beside the summary until they
  disappeared, and the trail hid the row's icon; both remain visible now.
- The Discord account block is a proper identity card: a larger avatar, the
  display name, the @handle, a connection badge and the account ID.

## [0.20.61] - 2026-11-19

### Added

- "Start minimized" joins "Start with the system": the autostart entry gets
  the `--minimized` flag and KernelCode opens hidden in the background.

### Changed

- Manual update checks report inside the app. The GTK/WebKit message box is
  gone, and an available update opens the app's dialog with the release notes.
- The What's new modal translates its section headings and the recent release
  notes into the selected interface language.
- Settings dropdowns use the same sliding highlight as the rest of the app,
  with no duplicate native tooltip on hover.
- Provider model pickers group models by upstream provider (API plan), and a
  catalog refresh keeps the current default instead of promoting a new model.

### Fixed

- `cargo test` no longer sends the "session database recovered" desktop
  notification when it corrupts its temporary database, which looked like a
  real corruption report during ordinary development.

## [0.20.60] - 2026-11-19

### Added

- AppStream metadata for the packaged app, installed by the .deb, .rpm and
  AppImage, and validated by appimagetool during the repack. The desktop entry
  now carries a generic name, search keywords and notification support.

### Changed

- The app, bundle and crate descriptions name both runtimes instead of
  OpenCode alone, and the project page metadata follows the same wording.

### Fixed

- A question tool row now says "Preparing question form" while the call runs
  and shows a question icon instead of a generic tool spinner. Once answered,
  the row keeps what was asked and what was picked, including free-text
  answers, instead of collapsing to the bare word "question".
- DeepSeek Harness answers are read from the call's answer batch payload, so
  the transcript can pair them with their questions.

## [0.20.59] - 2026-11-19

### Fixed

- Discord presence now reads Discord's reply to each activity update and shows a rejected activity instead of pretending it was accepted; a broken socket invariant reconnects instead of panicking the worker; and the turn clock is frozen outside the render phase, so a discarded render cannot leak it.
- The idle card names the project once, the branded activity text is translated, animated avatars render as GIF, the fallback initial keeps emoji usernames intact, the CSP image source is scoped to the Discord avatars path, and a failed status listener no longer leaves an unhandled rejection.

## [0.20.58] - 2026-11-19

### Fixed

- A resumed turn no longer shows the harness default model when the saved
  model is missing from the freshly loaded catalog. The composer already kept
  the real id; the per-turn label now keeps it too.

## [0.20.57] - 2026-11-19

### Added

- Discord presence shows the elapsed time of the active turn only: the clock
  is dropped on idle and when the turn ends, so a finished turn cannot keep an
  old counter.
- The Discord settings status is pushed by the Rust worker on connection
  changes instead of being polled every three seconds.

### Changed

- Settled question answers now sit on the same line as the tool label, and the
  raw `question` tool name is translated to Question/Pergunta.
- Launch instructions returned by the subagent tool are shown as a compact
  "background" badge next to the run name instead of reading as its report.

### Fixed

- Removed the manual quota refresh button beside the usage numbers; they still
  refresh on mount, on a timer, on focus and when the details popover opens.

## [0.20.56] - 2026-11-19

### Fixed

- The context meter now shows the exact model window (e.g. `1.048.576`)
  instead of a rounded `1M`, so the compact token counts no longer look larger
  than the window they add up to.

## [0.20.55] - 2026-11-19

### Fixed

- Model catalogs are refreshed on every boot for every installed harness: the
  saved snapshot is dropped first, the picker stays empty until the live list
  lands, and a hung CLI cannot hold the splash past the eight-second cap.
- The boot failure card's quit button now uses the Tauri lifecycle command
  instead of `window.close()`, which the webview ignores for a window it did
  not open.
- The navigation measurement flag is read lazily and fails closed, so blocked
  storage cannot turn a diagnostic flag into a boot failure.

## [0.20.54] - 2026-11-19

### Fixed

- Discord Rich Presence no longer sends a start timestamp, so the idle card cannot keep an elapsed counter from an earlier turn. The settings status checks right after the switch flips instead of waiting fifteen seconds, and says "Verificando o Discord…" while it does. The master switch no longer repeats the section description.

## [0.20.53] - 2026-11-19

### Fixed

- Discord Rich Presence reads "Assistindo" instead of "Jogando", no longer repeats the application name on the activity line, and drops the play timer while idle. Idle shows "Ocioso" with the project name (when enabled) or "Sem sessão ativa".

## [0.20.52] - 2026-11-19

### Added

- Discord Rich Presence, opt-in under Settings > General: the profile shows
  what the app is doing (working, in a session, waiting for approval, or idle
  after five minutes or a minimized window). The project name has its own
  switch and only the folder name is ever sent; no prompt, path, model or host
  information leaves the app. The Rust side speaks the local Discord IPC
  protocol, coalesces updates to respect Discord's rate limit, clears the
  activity when the switch goes off, and reconnects when Discord opens.

## [0.20.51] - 2026-11-19

### Fixed

- Workspace-write sandbox: a failure now blocks the command instead of running
  it on the host, a host-wide root is refused, the cargo credentials and bin
  directory stay read-only, the sandbox roots sidecar is written durably and an
  unreadable one blocks instead of running unconfined, and harness HTTP no
  longer follows redirects.
- Session startup: a corrupt database is quarantined as
  `kernelcode.db.corrupt-<stamp>` and a fresh store starts; other startup
  failures print their cause instead of panicking.
- Data migration: the old MonoCode directory is copied into a staging
  directory and renamed into place with its marker, so an interrupted run can
  no longer look like existing data.
- Projects, notes and files: removing a project reports the steps that failed
  and keeps its logo while chats remain; a failed note delete keeps autosave
  and shows the error; markdown links resolve inside remote workspaces.
- Workspace state: a restored snapshot drops panes and a focus that no longer
  exist, and dropping the last file of an editor-only tab keeps the tab
  consistent.
- Monos: a renamed project is rebased in every roster entry, a reaction after
  an internal completion notice no longer splices the report away, and a Mono
  save restores omitted tool output before replacing the stored rows.
- Harness: a failed turn clears its active state, a compaction terminal can no
  longer swallow the turn's completion, DSH subagents reach the transcript, a
  goal outlives the one-hour command cap, `/btw` accepts a turn whose last
  prompt joined mid-flight, and the compact BTW composer refuses files it
  cannot send.
- Search, previews and diffs: whole-word search matches at the start of a line,
  `git grep` skips binary hits, preview truncation respects character
  boundaries, and Azure DevOps PRs page through every changed file.
- Terminal and shell: the new-tab and terminal-beside-session actions reach
  their targets, the clipboard refuses payloads its own reader would reject, a
  drag with a lost pointer release ends, and a collapsed block finishes even
  when the app disables animations.
- Remote host: a failed startup closes the listener and releases ownership, and
  a live legacy `monocode-host` is recognized instead of treated as stale.

## [0.20.50] - 2026-11-18

### Added

- Line-review tooling: six skills under `.agents/skills` drive an architecture, clean-code, performance, test and UI/copy pass, and `scripts/review-scope.mjs` turns a diff into units with new-side line numbers, producing a coverage ledger that refuses to certify a review until every changed line has a verdict.

### Changed

- Release that consolidates the changes shipped in 0.20.42 and 0.20.43: the live line keeps naming a command that runs after the turn settles, settled questions render as answer capsules, and a subagent's row follows its own run status.

### Fixed

- A project folder that is not a Git checkout no longer reports Git's "not a git repository" fatal in the inbox: the source has nothing to list there, and the panel says so without offering a retry that could only fail again.
- The background live line now appears only on the last turn; earlier settled turns keep their finished summary instead of repeating the running-command label.

## [0.20.43] - 2026-11-18

### Changed

- A settled question's answer is a capsule: the chosen option, its position among the options and the question it answered, with the full option list a click away. Free text gets its own mark and a skipped question stays neutral.
- A subagent's row now follows the run, not the call that spawned it: the mascot keeps animating and the step count pulses while the child works, and completed, failed and cancelled runs get their own colour.

### Fixed

- The interface blur setting now reaches every glass surface — popovers, toasts, pickers and dialogs — in both blur variants, and at zero those surfaces take the window's background instead of staying translucent.

## [0.20.42] - 2026-11-17

### Changed

- A turn that yields with a background command still running keeps its live line: the elapsed clock continues and the line names the background work ("executando comando em segundo plano", or the command count) until the shell exits.

### Fixed

- A closing activity fold spreads its movement over the full 260ms exit instead of front-loading 90% of it into the first 90ms, so a one-row fold no longer reads as a pull.

## [0.20.41] - 2026-11-17

### Removed

- The **Command Center** page and its sidebar entries, along with the command model, adapters, polling hook and orchestration. The live background badge and its shared store were also removed, reverting the transcript to its previous behaviour.

## [0.20.36] - 2026-11-16

### Fixed

- Regex search outside a Git repository now reports an error instead of silently returning no matches. The filesystem fallback cannot evaluate a regex, so an empty result was indistinguishable from a supported search with no hits.
- Poisoned locks are no longer silently recovered: the PTY descriptor, session map and writer use `expect("... lock poisoned")`, and the session store reports the poisoning cause instead of a generic "locked" message. Reading a half-mutated descriptor after a panic could operate on a closed or recycled fd.
- The glob import in `checkpoint/turn.rs` was replaced with explicit imports.

### Changed

- Every `unsafe` block in `src-tauri` now carries a `// SAFETY:` comment explaining why its invariants hold. Two existing `// Safety:` comments were normalized to the same spelling.
- `[workspace.lints]` now enables `clippy::undocumented_unsafe_blocks` and `clippy::wildcard_imports`, so a new unannotated FFI block or glob import fails the Rust gate.

## [0.20.35] - 2026-11-16

### Fixed

- An OpenCode turn could stay marked "working" forever when the event stream dropped its `session.inbox.delivered` frame or a reconnect could not reconstruct it. The terminal event now settles the awaited inbox after a short grace period, a resynced terminal re-emits its delivery frame, and a turn with no stream activity for ten minutes fails instead of hanging.
- The window's close and focus listeners could be registered twice under React StrictMode: Tauri's `listen()` resolves asynchronously, so the first synchronous cleanup had no handle to remove. Cleanup now removes the handle even when it resolves after the effect was disposed.
- The model picker in a remote session could loop refreshing the catalog. `refresh` produced a new source identity, which re-ran the effect that called `refresh`; the picker now reads the source through a ref.
- A quit interruption was recognized only by its translated text, so changing the interface language hid "Continue". The `notice: "interrupt"` tag is now the source of truth.
- The "show unavailable" sidebar filter was saved but never read back, so it reset on reload.
- The virtual transcript step test could fail intermittently under full-suite load; it now polls `reveal()` until the scroll engine is ready.
- A closing subagent trail folds over 260ms instead of 180ms, and the grid track reaches zero before the steps unmount, so the exit no longer jumps its last 4px.

## [0.20.33] - 2026-11-16

### Changed

- A closing subagent trail now animates out instead of unmounting its steps in one frame: the body stays mounted through the 180ms grid collapse and unmounts 260ms later, and `prefers-reduced-motion` skips the transition.
- Tool rows speak in the call's own tense. A pending edit reads "Preparing to edit file", a running one "Editing file", a shell row "Preparing to run command" / "Running command", and failures say so. The provider's raw names (`write`, `bash`) no longer reach the row or its accessible name; the file or command stays beside the sentence.

### Added

- A session's delegated runs are now read by one adapter for OpenCode's `task` and DSH's subagent: name, agent type, model, state and step count, with cancelled runs counted as failed. Groundwork for the sidebar tree.

## [0.20.32] - 2026-11-16

### Fixed

- The project picker in the composer opens above the whole box instead of over its own row, so the menu no longer sits on top of the provider banner and the checkout line.
- The project button lost its native tooltip. The floating "~" over the prompt was the full-path label; the menu shows the path and the accessible name still names the project.

## [0.20.31] - 2026-11-16

### Added

- When a turn ends with items still open in its task list, the card now says "Turn ended · N pending" and offers **Continue tasks**, which sends a follow-up asking the agent to finish them. While the turn runs, or when nothing is pending, the card stays quiet; nothing is sent automatically.

## [0.20.30] - 2026-11-16

### Changed

- A command's output is read in pages instead of stopping at a fixed window. The row reads 12k bytes from the service cursor, keeps reading while the command runs (staying on the newest line), and offers "Load more" until the service reports the output complete. A shell id seen while running is remembered by directory and command, so a row opened after the run can still page.

## [0.20.29] - 2026-11-16

The commands panel is gone: a command's output now opens under the command
itself, in the conversation.

### Added

- Clicking a shell row in the transcript expands its output below the row. The transcript entry is found by tool call id; while the command still runs, the shell service is read on a short cadence, so the output grows in place.

### Removed

- The commands page, its footer chip, the title-bar entry, the `⇧⌘J` shortcut and its Settings → Shortcuts row, and the commands tab type that carried a session's provider id. The split beside the conversation it used to open no longer exists. The inset layout keeps its Tasks tab.

## [0.20.28] - 2026-11-16

### Fixed

- A command no longer appears twice in the commands panel. A transcript copy can arrive twice — the same call id in two parts, or one run recorded under two ids in a message — and each copy became its own identical row. Runs are keyed by id now; a repeated id keeps the fresher copy and keeps the output from either one.
- The footer's running count stops blinking while the agent works. The shell stream reports every command on start and on exit, so a quick command flipped the badge on and off; the count now holds its value until it settles, which still shows a long-running shell.

## [0.20.27] - 2026-11-16

### Fixed

- The footer's commands chip stops blinking during a background command. It asked the transcript for a shell *preview*, which only exists for commands with an inferred path (`cat`, `grep`); `pnpm test` left no trace, so the chip appeared from the running count and vanished the moment the shell exited. It now reads the tool kind, so the chip stays for as long as the transcript holds a shell command.

## [0.20.26] - 2026-11-16

An empty session stops jumping when a panel opens beside it, the commands
entry moved out of the title bar and into the session footer, and a plan can
be revised from its own card.

### Changed

- The commands list lives in the session footer, as a chip beside the running-terminal control. It appears only when the session has a shell command in its transcript or one still running, so a brand-new session no longer offers a panel that says it has none. The title-bar button is gone; `⌘⇧J` and its entry in Settings → Shortcuts stay.
- An empty session keeps its invitation centered when a side pane opens. The composer used to drop to the bottom in one frame — the split narrowed the pane below `4xl`, the bottom spacer gave way, and the split also flipped the dock decision — which read as a jump. Both paths are gone.

### Added

- A plan card can ask for a revision: "Request changes" arms Plan mode in that session's composer and takes focus, so the adjustment lands in the same conversation. A newer plan mutes the older card and removes its Build, and the plan pane's Build refuses a superseded revision too.

## [0.20.25] - 2026-11-15

The scroll-time blur pause from 0.20.24 was a measured trade, but in use it
reads as a defect: the frost vanished the moment the wheel moved and returned
160 ms after the last event. Reverted, and the shorter bloom stays.

### Changed

- The composer's frost and the card frost over the transcript keep their backdrop blur while a scroller moves. The `<html data-scrolling>` window, its capture-phase listener and `startScrollActivity` are gone, so nothing in the app toggles the blur at runtime.
- The cost that pause avoided is back: about 15 CPU points while the transcript scrolls, measured at 1080p on WebKitGTK 2.54. The fresh-turn bloom still runs 1.2 s instead of 2.4 s, which is where 0.20.24's other gain stays.

## [0.20.24] - 2026-11-15

Measured on the real engine (WebKitGTK 2.54, 1080p): the two frosted composer
surfaces cost about 15 CPU points while the transcript scrolls, and the
fresh-turn bloom costs about 18 points while it runs. Both changes trade a
little of the effect for that CPU; nothing else in the UI moved.

### Changed

- While a scroller is moving, the composer's frost and the card frost over the transcript drop their backdrop blur. The tint stays, so the surface keeps its shape, and the blur returns 160 ms after the last scroll event. The document carries `data-scrolling` for that window.
- The fresh-turn bloom runs for 1.2 s instead of 2.4 s. The animation still re-rasterizes its blurred shadow every frame, so a shorter window is the cheapest honest way to halve that spike.

## [0.20.23] - 2026-11-15

Seventeen read-only audits covered every directory in the repository. This
release ships the fixes they proved and the repository work they found
missing; the findings that did not fit are listed in the local backlog.

### Added

- CI runs `check:boundaries`, so the architecture ratchet that sits exactly at its ceiling now fails a pull request instead of only `check:all`.
- CI runs the release-channel test. The file existed with no runner: `vitest` never matched a `node:test` file.
- `rust-toolchain.toml` pins Rust 1.98.0 — the version the workspace is clippy-clean on — and the workspace declares the same MSRV, so a new stable cannot fail a pull request on a lint nobody adopted.
- `package.json` pins pnpm 12.17.0 through `packageManager`; the three CI jobs read it from there instead of repeating a version.

### Changed

- The eleven guides the repository cites are tracked again. `eslint.config.mjs` points at `docs/ARCHITECTURE.md`, `check-version.mjs` validates `docs/index.html`, and a clone had neither; only `docs/local/` stays ignored.
- `CHANGELOG.md` has entries for 0.20.12 through 0.20.22, and `check:docs` now refuses a version without its own section, which is what let eleven releases ship without notes.
- The README states Wayland (with the `KERNELCODE_ALLOW_X11=1` escape hatch), the Node floor Vite 7 actually needs, the system-library helpers the repository already ships, and the pinned pnpm.

### Fixed

- Pinned deliverables survive a reload. The store rebuilt every block field by field and never copied the list, so the card disappeared the next time the session opened.
- Closing or reloading a window no longer kills the turns another window is running: `kill_all_children` stops every harness in the process and now runs only when the app is quitting.
- An autosave that fails for a reason other than a cross-window conflict is logged and shown once instead of being dropped, so the transcript on disk no longer falls behind the screen in silence.
- Two saves queued in the same tick no longer both expect the version the first one replaced. The conflict stamp is read and recorded inside the per-session write queue.
- A failed note deletion puts autosave back and says why. It used to leave autosave off for the rest of the session while every later edit was discarded.
- Cancelling an idle DeepSeek Harness session no longer drops the next prompt: a cancel is only recorded while a turn is starting or live.
- `/kernelcode-verify` works. It called a `sandboxedCommand` that existed nowhere, and the `kernelcode_verify` tool ran the project's check outside the workspace-write sandbox; both paths now share one wrapper that confines when the project is confined and blocks when it cannot.
- The remote host package is downloaded from this repository. The URL pointed at the upstream fork's releases while standing the binary up as a service on the user's machine.
- A remote configuration the host refuses is no longer resent on every render; the reason is shown and the change waits for the next edit.
- Creating a skill no longer replaces an existing `SKILL.md` with the blank template.
- An HTML artifact page can no longer load remote scripts or styles. Inline code still runs; remote images stay allowed.
- Every git call disables `core.fsmonitor`, so a repository carrying that setting cannot run a program through `status` or `diff`. `checkpoint/turn.rs` already did this; the shared command builder did not.

## [0.20.22] - 2026-11-15

### Fixed

- Closing or opening the file pane rewraps the transcript while the divider moves. The column animates its own width instead of staying pinned to the narrow measure until the slide ends, so the text no longer jumps in one step at the last frame.

## [0.20.21] - 2026-11-15

### Added

- Settings → Chat has a switch for the prompt outline rail.

### Changed

- A long prompt history samples the rail into at most 40 bars, keeping the first, the last and the active prompt. Bars never sit closer than 3 px, so the rail stays readable with hundreds of prompts.

## [0.20.20] - 2026-11-15

### Fixed

- A plaintext fence is no longer highlighted as JavaScript. Paths stop reading as comments and SHAs stop reading as numbers; a `text` fence only gets a language when the content actually looks like code.

## [0.20.19] - 2026-11-15

### Fixed

- The commands pane lists one row per running command, even when the service reports the same run under two ids, and each running row keeps its own clock.
- Cancelling the close dialog no longer falls through to the GTK confirmation after the timeout. A cancel is an answer, not a missing one.

## [0.20.18] - 2026-11-15

### Changed

- The turn bloom and the background grain animate on the compositor. Opacity and transform replace the paint-bound effects, so a running turn stops repainting the transcript behind it.

## [0.20.17] - 2026-11-15

### Changed

- The commands pane opens on what is running. Finished commands live behind a collapsible section with a count, and an idle session says so instead of showing an empty list.

## [0.20.16] - 2026-11-15

### Fixed

- A checkpoint whose snapshot was pruned now degrades to "stale" with a rebuild action instead of surfacing git's fatal error.

## [0.20.15] - 2026-11-15

### Added

- Every file an edit touched shows its line counts (`+N`/`-M`) beside the name, gated by a Settings → Chat switch.

## [0.20.14] - 2026-11-15

### Fixed

- The task dock belongs to the turn that produced it, so it disappears when the turn ends instead of following the composer into the next one.
- Closing a window no longer interrupts the turns running in it. The close dialog offers to keep them running in the background.

## [0.20.13] - 2026-11-15

### Added

- The DeepSeek Harness integration handles three session events it used to drop: the model a session selected, the deliverables a turn presented, and a question the user cancelled.

## [0.20.12] - 2026-11-15

### Fixed

- The pending-task list and the question card use the composer's frosted surface and its 6 px gutter, so they line up with the input instead of floating on an opaque panel.

### Changed

- The deliverable card reads and writes through a data module instead of calling the bridge from the component.
- The autostart calls moved out of the settings model into the data layer.

## [0.20.11] - 2026-11-15

### Fixed

- The model picked for a session survives closing and reopening it. The choice is saved as soon as it changes, and the boot refresh no longer replaces the model of a conversation that the live catalog does not list.

## [0.20.10] - 2026-11-14

### Changed

- Closing a window with running chats asks in the app's own dialog instead of a GTK message box. The native dialog stays as the fallback when the interface cannot answer in time, so a frozen window still closes.

## [0.20.9] - 2026-11-14

### Added

- Settings → General → System has a switch to start KernelCode with the desktop session. It writes the standard XDG autostart entry for the installed file — the AppImage path rather than the temporary mount — and removes it when turned off.

## [0.20.8] - 2026-11-14

### Changed

- The DeepSeek Harness icon is the official whale mark from the deepseek-harness repository, shipped as vector art instead of a 28 px raster, so it stays sharp in the model picker and the session rail.

## [0.20.7] - 2026-11-14

### Added

- Files can be pinned as deliverables of a turn from the explorer menu. The transcript shows each one as a card with its icon, name and path, and actions to open it, reveal it in the folder, copy the path or remove it.

### Changed

- The changed-files card opens showing the files it touched, instead of listing only the first three behind a toggle.

## [0.20.6] - 2026-11-14

### Fixed

- Image attachments staged inside a project render again in the composer and in the transcript. The staged folder is allowed in the asset protocol scope, so the preview no longer falls back to a broken image once the sent path replaces the in-memory preview.
- The usage popover keeps 8 px of visible clearance from the sidebar and the footer, with its content inset 16 px from the sides and 12 px above the bottom edge.

## [0.20.5] - 2026-11-14

### Added

- Pasted attachments are staged inside the project, in `.kernelcode/attachments`, so a session limited to its workspace can read them. The folder is kept out of Git through `.git/info/exclude`, and copies older than a day are pruned when the next attachment arrives.

### Fixed

- The usage popover gives its header and limit rows more inner padding, so the content clears the rounded corners and the panel edges.

## [0.20.4] - 2026-11-14

### Fixed

- The usage popover uses an 8 px corner radius, matching the 8 px clearance below it and the compact corners of the usage chip.

## [0.20.3] - 2026-11-14

### Fixed

- The usage popover keeps 8 px of visible clearance from the sidebar and from the usage chip after accounting for the focus ring and frame border.

## [0.20.2] - 2026-11-14

### Fixed

- An open popover now follows its anchor when the window layout shifts, such as when the sidebar or footer reflows, instead of staying at the position where it first opened.

## [0.20.1] - 2026-11-14

### Fixed

- In fullscreen, approval toasts, the harness update banner, reminders, and the usage popover now start below the title bar. A single measured chrome inset is shared by all floating surfaces, and a tall usage popover scrolls inside the remaining height instead of covering the window tabs.

## [0.20.0] - 2026-11-14

### Removed

- Obscura browser integration removed completely: the Settings page, MCP server entry, managed binary and worker, `kernelcode-obscura` skill, Rust module and commands, documentation, and the `flate2`, `tar`, and `zstd` dependencies. Generic MCP server management is unchanged.

### Fixed

- Right-clicking the model control now follows the same provider visibility as the full picker. Recent models from providers turned off in Settings → Providers are no longer listed, and selecting one is rejected; the rule covers global and per-project hiding.

## [0.19.0] - 2026-11-01

### Added

- Coverage floors per module in `vitest.config.ts`, reported by `pnpm run test:coverage`.
- A Playwright fixture that renders the full app with the Tauri `invoke` bridge mocked, covering six end-to-end flows in Chromium.
- A render collector and a bundle budget that fail when the initial bundle or the largest lazy chunk exceeds its limit.
- An optimization plan and tech-debt notes in `docs/`, alongside the existing testing and performance docs.

### Changed

- pnpm replaces npm as the package manager, and `package-lock.json` is gone.
- The performance harness runs Playwright in `benchmark` mode.

### Fixed

- Prettier is a runtime dependency again, so formatting a file from the editor no longer fails.
- The motion-pane browser harness matches the current component API.
- Full backend/frontend audit remediation: transactional migrations, optimistic session revisions, per-window workspace snapshots, durable attachments, idempotent OpenCode replies, and safer PTY lifecycle.
- The model picker keeps the full model name visible and moves provider, context, and effort metadata to a second line.
- DeepSeek Harness long turns are no longer cut off at 30 minutes. A turn now times out only after 30 minutes without any provider activity, with a 12-hour absolute backstop; a timeout also stops the stale process so the next prompt starts cleanly.
- The application icon and in-app mark use the new KernelCode logo. KDE desktop entries now use a versioned icon name and refresh the icon/KService caches, so an AppImage update does not keep the previous artwork.
- When the task card scrolls out of view, a compact task strip stays above the composer with the current task, progress, remaining count, and an expandable full list.
