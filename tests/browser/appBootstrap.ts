/**
 * Boots the real app shell with a mocked Tauri backend.
 *
 * The page is only served by the `benchmark` Vite mode, where
 * `@tauri-apps/api/core` resolves to `tauriFixture.ts` and routes every
 * command through `window.workspaceInvoke`.
 */

const PROJECT = "/tmp/kernelcode-e2e";
const params = new URLSearchParams(location.search);
const fullscreen = params.get("fullscreen") === "1";

const EMPTY: Record<string, unknown> = {
  home_dir: "/home/e2e",
  take_window_transfer: null,
  workspace_get_snapshot: null,
  list_in_flight_sessions: [],
  session_list_in_flight: [],
  session_list_by_project: [],
  session_list_linked: [],
  harness_runtime_binary_paths: {},
  performance_prefs: {
    current: { hardwareAcceleration: true, disableDmabufRenderer: false },
    boot: { hardwareAcceleration: true, disableDmabufRenderer: false },
  },
  performance_applied_env: [],
  render_host_info: { sessionType: "wayland", desktop: "KDE" },
  list_external_editors: [],
  list_dir: [],
  list_project_files: [],
  list_skills: [],
  stat_files: [],
  clipboard_file_paths: [],
  git_locate_files: [],
  git_commit_files: [],
  fs_watch: [],
  mcp_discover: [],
  session_checkpoint_status: { files: [] },
  pty_status: { foreground: null },
  git_branches: { current: "main", local: ["main"], remote: [] },
  git_pr_status: null,
  resolve_project_location: null,
  session_usage: null,
  session_usage_limit: null,
  context_usage: null,
  default_cwd: PROJECT,
  perf_enabled: false,
  "plugin:webview|set_webview_zoom": null,
  "plugin:app|version": "0.20.4-e2e",
  "plugin:app|bundle_type": "appimage",
  "plugin:window|is_maximized": false,
  "plugin:window|is_fullscreen": fullscreen,
  "plugin:window|set_title": null,
  "plugin:updater|check": null,
  "plugin:updater|download_and_install": null,
  "plugin:process|restart": null,
  control_load: null,
  fetch_opencode_go_usage: null,
  harness_update_check_claim: false,
  harness_resolve_opencode: null,
  opencode_account: null,
  set_window_glass_enabled: null,
  workspace_set_snapshot: null,
  reminder_list: [],
  reminder_take_open: null,
  reminder_register_window: null,
  reminder_configure: null,
  automations_list: [],
  automation_runs_recover: [],
  git_diff_stats: { files: 0, additions: 0, deletions: 0 },
  git_worktrees: { worktrees: [], defaultRoot: PROJECT },
  git_github_repositories: [],
  git_github_status: { connected: false },
  linear_status: { connected: false },
  jira_status: { connected: false, site: "", email: "" },
  gitlab_status: { connected: false, url: "" },
  azure_devops_status: { connected: false },
  notes_list: [],
  set_active_turns: null,
  set_performance_prefs: null,
  power_prefs: { preventSleepDuringTurns: false },
  set_power_prefs: null,
  autostart_status: { enabled: false, minimized: false },
  harness_kill: null,
};

type Harness = {
  unhandled: string[];
  project: string;
};

const harness: Harness = { unhandled: [], project: PROJECT };

async function route(
  command: string,
  args?: Record<string, unknown>,
): Promise<unknown> {
  if (command === "plugin:event|listen") return 0;
  if (command === "plugin:event|unlisten") return undefined;
  if (command in EMPTY) return EMPTY[command];
  harness.unhandled.push(command);
  return null;
}

if (params.get("project") === "e2e") {
  localStorage.setItem(
    "kernelcode.recentProjects",
    JSON.stringify([{ path: PROJECT, openedAt: Date.now() }]),
  );
}

localStorage.setItem("kernelcode.locale", "en");

Object.assign(window, {
  workspaceInvoke: route,
  appHarness: harness,
  __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
  __TAURI_INTERNALS__: {
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main" },
    },
    transformCallback: () => 0,
    convertFileSrc: (path: string) => path,
    invoke: route,
  },
});

await import("../../src/main.tsx");
