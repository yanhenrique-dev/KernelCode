// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newSession, type Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { useWorkspaceTabLifecycle } from "./useWorkspaceTabLifecycle";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

vi.mock("../../features/terminal/model/terminalClose", () => ({
  confirmCloseTerminals: vi.fn(() => Promise.resolve(true)),
}));

type Api = ReturnType<typeof useWorkspaceTabLifecycle>;
type Options = Parameters<typeof useWorkspaceTabLifecycle>[0];

let root: Root;
let container: HTMLDivElement;

function tab(id: string, sessionId = `session-${id}`): WorkspaceTab {
  return {
    kind: "session",
    id,
    layout: { type: "leaf", id: sessionId },
    focusedId: sessionId,
    editorPanes: [],
    terminalPanes: [],
  };
}

function userSession(cwd = "/project"): Session {
  // Busy keeps a fresh session from counting as blank.
  return { ...newSession("opencode", cwd), busy: true };
}

function makeOptions(overrides: Partial<Options> = {}) {
  const navigation: DisplayedTabNavigation = {
    tabs: [tab("tab-1"), tab("tab-2")] as unknown as DisplayedTabNavigation["tabs"],
    activeId: "tab-1",
    select: vi.fn(),
  };
  const defaults = {
    activeTab: undefined as WorkspaceTab | undefined,
    tabsRef: { current: [tab("tab-1"), tab("tab-2")] },
    sessionsRef: { current: [] as Session[] },
    activeTabIdRef: { current: "tab-1" },
    dirtyFilesRef: { current: new Set<string>() },
    displayedTabNavigation: { current: navigation },
    insetLayoutRef: { current: false },
    monoViewIdRef: { current: null },
    tabCloseScope: "workspace" as const,
    tabWorktreeOf: () => null,
    tabWorkspace: () => null,
    projectCwd: "/project",
    sidebarCwd: "/project",
    closeMonoView: vi.fn(),
    onCloseTab: vi.fn(),
    onCloseTabs: vi.fn(),
    onCloseFile: vi.fn(),
    persistSession: vi.fn(),
    rememberRemoteSession: vi.fn(),
    rememberRemotePendingWorktree: vi.fn(),
    refreshHistory: vi.fn(),
    setTabs: vi.fn(),
    setSessions: vi.fn(),
    setDirtyFiles: vi.fn(),
    setComposerFocused: vi.fn(),
    confirmDiscard: vi.fn(() => Promise.resolve(true)),
  } satisfies Options;
  return Object.assign(defaults, overrides);
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useWorkspaceTabLifecycle(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
}

function applyLastUpdate(
  setter: (...args: unknown[]) => unknown,
  previous: unknown[],
) {
  const value = vi.mocked(setter).mock.calls.at(-1)?.[0];
  return typeof value === "function" ? value(previous) : value;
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

describe("useWorkspaceTabLifecycle", () => {
  it("clears a tab back to a blank session", async () => {
    const options = makeOptions();
    const session = userSession();
    const workspace = tab("tab-1", session.id);
    options.tabsRef.current = [workspace, tab("tab-2", "session-other")];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onClearTabSession("tab-1"));

    expect(options.persistSession).toHaveBeenCalledWith(session);
    expect(options.refreshHistory).toHaveBeenCalledWith("/project");
    const sessions = applyLastUpdate(options.setSessions, [session]);
    expect(sessions).toHaveLength(2);
    const tabs = applyLastUpdate(
      options.setTabs,
      options.tabsRef.current,
    ) as WorkspaceTab[];
    expect(tabs[0].editorPanes).toEqual([]);
    expect(tabs[0].focusedId).not.toBe(session.id);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
  });

  it("keeps the tab when the unsaved confirmation is cancelled", async () => {
    const options = makeOptions({
      confirmDiscard: vi.fn(() => Promise.resolve(false)),
    });
    const session = userSession();
    const workspace = tab("tab-1", session.id);
    const file = { id: "file-1", path: "/project/a.ts", cwd: "/project" };
    workspace.editorPanes = [
      { id: "pane-1", files: [file], activeFileId: file.id },
    ];
    options.tabsRef.current = [workspace, tab("tab-2", "session-other")];
    options.sessionsRef.current = [session];
    options.dirtyFilesRef.current = new Set([file.id]);
    const get = mount(options);
    await act(async () => get().onClearTabSession("tab-1"));

    expect(options.setTabs).not.toHaveBeenCalled();
    expect(options.persistSession).not.toHaveBeenCalled();
  });

  it("closes every other tab and clears the active one", async () => {
    const options = makeOptions();
    const session = userSession();
    options.tabsRef.current = [tab("tab-1", session.id), tab("tab-2", "other")];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onCloseEveryTab());

    expect(options.onCloseTabs).toHaveBeenCalledWith(["tab-2"], "tab-1", {
      confirmed: true,
    });
    expect(options.persistSession).toHaveBeenCalledWith(session);
  });

  it("closes open editor panes before every tab", async () => {
    const options = makeOptions();
    const session = userSession();
    const file = { id: "file-1", path: "/project/a.ts", cwd: "/project" };
    const workspace = tab("tab-1", session.id);
    workspace.editorPanes = [
      { id: "pane-1", files: [file], activeFileId: file.id },
    ];
    options.tabsRef.current = [workspace, tab("tab-2", "other")];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onCloseAllTabs());

    const tabs = applyLastUpdate(
      options.setTabs,
      options.tabsRef.current,
    ) as WorkspaceTab[];
    expect(tabs[0].editorPanes).toEqual([]);
    expect(options.onCloseTab).not.toHaveBeenCalled();
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
  });

  it("closes the focused file through onClosePane", async () => {
    const options = makeOptions();
    const workspace = tab("tab-1");
    const file = { id: "file-1", path: "/project/a.ts", cwd: "/project" };
    workspace.focusedId = "pane-1";
    workspace.editorPanes = [
      { id: "pane-1", files: [file], activeFileId: file.id },
    ];
    options.activeTab = workspace;
    options.tabsRef.current = [workspace];
    const get = mount(options);
    await act(async () => get().onClosePane());

    expect(options.onCloseFile).toHaveBeenCalledWith("pane-1", "file-1");
  });

  it("closes the tab when the last session pane goes away", async () => {
    const options = makeOptions();
    const session = userSession();
    const workspace = tab("tab-1", session.id);
    options.activeTab = workspace;
    options.tabsRef.current = [workspace, tab("tab-2", "other")];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onClosePane(session.id));

    expect(options.onCloseTab).toHaveBeenCalledWith("tab-1");
  });

  it("closes a title tab, or its pane when it is the only tab", async () => {
    const options = makeOptions();
    options.tabsRef.current = [tab("tab-1")];
    options.activeTabIdRef.current = "tab-1";
    const get = mount(options);
    await act(async () => get().onCloseTitleTab("tab-1"));

    expect(options.closeMonoView).toHaveBeenCalled();
    expect(options.onCloseTab).not.toHaveBeenCalled();
  });
});
