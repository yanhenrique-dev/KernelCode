// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { useWorkspaceTerminalOpen } from "./useWorkspaceTerminalOpen";

vi.mock("../../features/workspace/model/layout", () => ({
  newTerminalFile: (cwd: string, title?: string) => ({
    id: `file:${cwd}`,
    cwd,
    path: title ?? "Terminal",
  }),
  newTerminalWorkspaceTab: (file: { id: string }) => ({
    id: "tab:new",
    kind: "session",
    focusedId: file.id,
  }),
  nextTerminalTitle: () => "Terminal 2",
  openTerminalTab: (tab: object, file: object) => ({ ...tab, opened: file }),
}));

vi.mock("../../features/projects/model/recents", () => ({
  isLocalProject: (path: string) => path.startsWith("/"),
  isRemoteProjectPath: () => false,
}));

type Api = ReturnType<typeof useWorkspaceTerminalOpen>;
type Options = Parameters<typeof useWorkspaceTerminalOpen>[0];

let root: Root;
let container: HTMLDivElement;

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: "session-1",
    cwd: "/project",
    harness: "opencode",
    busy: false,
    blocks: [],
    ...overrides,
  } as Session;
}

function tab(overrides: Partial<WorkspaceTab> = {}): WorkspaceTab {
  return {
    id: "tab-1",
    kind: "session",
    focusedId: "session-1",
    ...overrides,
  } as WorkspaceTab;
}

function makeOptions(overrides: Partial<Options> = {}) {
  const lastPersisted = new Map([["session-1", "persisted"]]);
  const defaults = {
    projectCwd: "/project",
    projectCwdRef: { current: "/project" },
    terminalCwd: "/project/terminal",
    sidebarCwd: "/project",
    activeTab: tab(),
    sessionsRef: { current: [session()] },
    lastPersisted: { current: lastPersisted },
    appendTab: vi.fn(),
    setActiveTabId: vi.fn(),
    setComposerFocused: vi.fn(),
    setSessions: vi.fn(),
    setTabs: vi.fn(),
    openProjectTerminal: vi.fn(() => false),
    forgetHarnessSession: vi.fn(),
  } satisfies Options;
  return Object.assign(defaults, overrides);
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useWorkspaceTerminalOpen(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
}

function applyLastUpdate(
  setter: (...args: unknown[]) => unknown,
  previous: unknown[],
) {
  const update = vi.mocked(setter).mock.calls.at(-1)?.[0] as (
    value: unknown[],
  ) => unknown[];
  return update(previous);
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useWorkspaceTerminalOpen", () => {
  it("prefers the project dock when it opens", () => {
    const options = makeOptions({
      openProjectTerminal: vi.fn(() => true),
    });
    mount(options)().onOpenTerminal("/work");
    expect(options.openProjectTerminal).toHaveBeenCalledWith("/work");
    expect(options.appendTab).not.toHaveBeenCalled();
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("opens its own tab when requested or when no tab is active", () => {
    const options = makeOptions({ activeTab: undefined });
    mount(options)().onOpenTerminal("/work", true);
    expect(options.appendTab).toHaveBeenCalledWith(
      expect.objectContaining({ id: "tab:new" }),
      "/project",
    );
    expect(options.setActiveTabId).toHaveBeenCalledWith("tab:new");
    expect(options.setComposerFocused).toHaveBeenCalledWith(false);
  });

  it("retires a blank session and opens the terminal in its pane", () => {
    const options = makeOptions();
    mount(options)().onOpenTerminal("/work");
    expect(options.forgetHarnessSession).toHaveBeenCalledWith(
      "opencode",
      "session-1",
    );
    expect(options.lastPersisted.current.has("session-1")).toBe(false);
    const sessions = applyLastUpdate(
      options.setSessions,
      options.sessionsRef.current,
    ) as Session[];
    expect(sessions).toEqual([]);
    const tabs = applyLastUpdate(options.setTabs, [tab()]) as WorkspaceTab[];
    expect(tabs[0]).toMatchObject({ opened: { cwd: "/work" } });
  });

  it("stays put outside a local project", () => {
    const options = makeOptions();
    mount(options)().onOpenTerminal("relative/path");
    expect(options.openProjectTerminal).not.toHaveBeenCalled();
    expect(options.setComposerFocused).not.toHaveBeenCalled();
  });

  it("opens a terminal beside a session instead of in the dock", () => {
    const options = makeOptions({
      sessionsRef: {
        current: [session({ worktreeCwd: "/worktree" })],
      },
    });
    mount(options)().onNewTerminalInSession("session-1");
    expect(options.openProjectTerminal).not.toHaveBeenCalled();
    const tabs = applyLastUpdate(options.setTabs, [tab()]) as WorkspaceTab[];
    expect(tabs[0]).toMatchObject({ opened: { cwd: "/worktree" } });
  });

  it("opens a new terminal tab instead of the dock", () => {
    const options = makeOptions({
      openProjectTerminal: vi.fn(() => true),
    });
    mount(options)().onNewTerminalTab();
    expect(options.openProjectTerminal).not.toHaveBeenCalled();
    expect(options.appendTab).toHaveBeenCalledWith(
      expect.objectContaining({ id: "tab:new" }),
      "/project",
    );
  });

  it("skips a session whose worktree was removed", () => {
    const options = makeOptions({
      sessionsRef: {
        current: [session({ worktreeRemoved: true })],
      },
    });
    mount(options)().onNewTerminalInSession("session-1");
    expect(options.openProjectTerminal).not.toHaveBeenCalled();
  });

  it("new terminal and new terminal tab use the terminal cwd", () => {
    const options = makeOptions();
    const get = mount(options);
    get().onNewTerminal();
    expect(options.openProjectTerminal).toHaveBeenCalledWith(
      "/project/terminal",
    );
    get().onNewTerminalTab();
    expect(options.openProjectTerminal).toHaveBeenLastCalledWith(
      "/project/terminal",
    );
  });
});
