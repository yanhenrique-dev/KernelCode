// @vitest-environment happy-dom
import { act, createElement, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newSession, type Session } from "../../features/sessions/model/session";
import {
  leaf,
  splitPane,
  type FilePaneTab,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { setWorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import { useWorkspaceTabLifecycle } from "./useWorkspaceTabLifecycle";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

const confirmCloseTerminals = vi.hoisted(() => vi.fn(() => Promise.resolve(true)));

vi.mock("../../features/terminal/model/terminalClose", () => ({
  confirmCloseTerminals,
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

function file(id: string, overrides: Partial<FilePaneTab> = {}): FilePaneTab {
  return { id, path: `/project/${id}.ts`, cwd: "/project", ...overrides };
}

function makeNavigation(ids = ["tab-1", "tab-2"]): DisplayedTabNavigation {
  return {
    tabs: ids.map((id) => ({ id })) as unknown as DisplayedTabNavigation["tabs"],
    activeId: ids[0] ?? "",
    select: vi.fn(),
  };
}

function makeOptions(overrides: Partial<Options> = {}) {
  const navigation = makeNavigation();
  const defaults: Options = {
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
  };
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

function applyLastUpdate<T>(setter: Dispatch<SetStateAction<T>>, previous: T): T {
  const value = vi.mocked(setter).mock.calls.at(-1)?.[0] as T | ((prev: T) => T);
  return typeof value === "function" ? (value as (prev: T) => T)(previous) : value;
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
  setWorktreeFocus("/project", undefined);
});

describe("useWorkspaceTabLifecycle characterization", () => {
  it("selects the neighbour instead of clearing a blank tab", async () => {
    const options = makeOptions();
    const session = newSession("opencode", "/project");
    const workspace = tab("tab-1", session.id);
    options.tabsRef.current = [workspace, tab("tab-2", "other")];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () =>
      get().onClearTabSession("tab-1", { selectNeighbor: true }),
    );

    expect(options.displayedTabNavigation.current.select).toHaveBeenCalledWith(
      "tab-2",
    );
    expect(options.persistSession).not.toHaveBeenCalled();
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("does not clear a tab whose session is missing", async () => {
    const options = makeOptions();
    const workspace = tab("tab-1", "missing-session");
    workspace.editorPanes = [
      { id: "pane-1", files: [file("file-1")], activeFileId: "file-1" },
    ];
    options.tabsRef.current = [workspace];
    options.dirtyFilesRef.current = new Set(["file-1"]);
    const get = mount(options);
    await act(async () => get().onClearTabSession("tab-1"));

    expect(options.confirmDiscard).not.toHaveBeenCalled();
    expect(options.setTabs).not.toHaveBeenCalled();
    expect(options.persistSession).not.toHaveBeenCalled();
  });

  it("keeps worktree focus on the replacement session", async () => {
    const options = makeOptions();
    const session = { ...userSession(), id: "session-1" };
    const workspace = tab("tab-1", session.id);
    options.tabsRef.current = [workspace];
    options.sessionsRef.current = [session];
    options.tabWorkspace = () => "/project/worktree";
    setWorktreeFocus("/project", {
      path: "/project/worktree",
      branch: "focus-branch",
    });
    const get = mount(options);
    await act(async () => get().onClearTabSession("tab-1"));

    const sessions = applyLastUpdate(options.setSessions, [session]) as Session[];
    const replacement = sessions.at(-1)!;
    expect(replacement.cwd).toBe("/project");
    expect(replacement.worktreeCwd).toBe("/project/worktree");
    expect(replacement.branch).toBe("focus-branch");
  });

  it("stops closing every tab when the unsaved prompt is cancelled", async () => {
    const options = makeOptions({
      confirmDiscard: vi.fn(() => Promise.resolve(false)),
    });
    const session = userSession();
    const workspace = tab("tab-1", session.id);
    workspace.editorPanes = [
      { id: "pane-1", files: [file("file-1")], activeFileId: "file-1" },
    ];
    options.tabsRef.current = [workspace, tab("tab-2", "other")];
    options.sessionsRef.current = [session];
    options.dirtyFilesRef.current = new Set(["file-1"]);
    const get = mount(options);
    await act(async () => get().onCloseEveryTab());

    expect(options.confirmDiscard).toHaveBeenCalledTimes(1);
    expect(confirmCloseTerminals).not.toHaveBeenCalled();
    expect(options.onCloseTabs).not.toHaveBeenCalled();
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("stops closing every tab when a terminal prompt is cancelled", async () => {
    confirmCloseTerminals.mockResolvedValueOnce(false);
    const options = makeOptions();
    const session = userSession();
    const workspace = tab("tab-1", session.id);
    workspace.terminalPanes = [
      {
        id: "pane-term",
        files: [file("term-1", { terminal: true })],
        activeFileId: "term-1",
      },
    ];
    options.tabsRef.current = [workspace, tab("tab-2", "other")];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onCloseEveryTab());

    expect(confirmCloseTerminals).toHaveBeenCalledTimes(1);
    expect(options.onCloseTabs).not.toHaveBeenCalled();
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("only closes tabs inside the requested scope", async () => {
    const options = makeOptions();
    const session = userSession();
    options.tabsRef.current = [
      tab("tab-1", session.id),
      tab("tab-2", "other-1"),
      tab("tab-3", "other-2"),
    ];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onCloseEveryTab(["tab-1", "tab-3"]));

    expect(options.onCloseTabs).toHaveBeenCalledWith(["tab-3"], "tab-1", {
      confirmed: true,
    });
  });

  it("seeds a session when the last tab had no session", async () => {
    const options = makeOptions();
    const workspace = tab("tab-1", "orphan-session");
    options.tabsRef.current = [workspace];
    const get = mount(options);
    await act(async () => get().onCloseEveryTab());

    const sessions = applyLastUpdate(options.setSessions, [] as Session[]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].cwd).toBe("/project");
    const tabs = applyLastUpdate(options.setTabs, [workspace]) as WorkspaceTab[];
    expect(tabs[0].focusedId).toBe(sessions[0].id);
    expect(tabs[0].editorPanes).toEqual([]);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
  });

  it("closes every tab from onCloseAllTabs when no editor is open", async () => {
    const options = makeOptions();
    const session = userSession();
    options.tabsRef.current = [tab("tab-1", session.id), tab("tab-2", "other")];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onCloseAllTabs());

    expect(options.closeMonoView).toHaveBeenCalled();
    expect(options.onCloseTabs).toHaveBeenCalledWith(["tab-2"], "tab-1", {
      confirmed: true,
    });
  });

  it("keeps an editor-only tab usable by seeding a session", async () => {
    const options = makeOptions();
    const workspace = tab("tab-1", "pane-1");
    workspace.editorPanes = [
      { id: "pane-1", files: [file("file-1")], activeFileId: "file-1" },
    ];
    options.tabsRef.current = [workspace];
    const get = mount(options);
    await act(async () => get().onCloseAllTabs());

    const sessions = applyLastUpdate(options.setSessions, [] as Session[]);
    expect(sessions[0].cwd).toBe("/project");
    const tabs = applyLastUpdate(options.setTabs, [workspace]) as WorkspaceTab[];
    expect(tabs[0].focusedId).toBe(sessions[0].id);
    expect(tabs[0].editorPanes).toEqual([]);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
  });

  it("keeps the surviving pane when an editor surface closes", async () => {
    const options = makeOptions();
    const session = userSession();
    const workspace = tab("tab-1", session.id);
    workspace.layout = splitPane(
      leaf(session.id),
      session.id,
      "right",
      "pane-1",
    );
    workspace.focusedId = "pane-1";
    workspace.editorPanes = [
      { id: "pane-1", files: [file("file-1")], activeFileId: "file-1" },
    ];
    options.tabsRef.current = [workspace];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onCloseAllTabs());

    const tabs = applyLastUpdate(options.setTabs, [workspace]) as WorkspaceTab[];
    expect(tabs[0].focusedId).toBe(session.id);
    expect(tabs[0].editorPanes).toEqual([]);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
  });

  it("closes the mono view before touching a workspace pane", async () => {
    const options = makeOptions();
    options.monoViewIdRef.current = "mono-1";
    const get = mount(options);
    await act(async () => get().onClosePane());

    expect(options.closeMonoView).toHaveBeenCalled();
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
    expect(options.onCloseFile).not.toHaveBeenCalled();
  });

  it("ignores pane ids that are not sessions", async () => {
    const options = makeOptions();
    options.activeTab = tab("tab-1");
    options.tabsRef.current = [options.activeTab];
    const get = mount(options);
    await act(async () => get().onClosePane("file-1"));

    expect(options.onCloseTab).not.toHaveBeenCalled();
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("persists and focuses the sibling when one session pane closes", async () => {
    const options = makeOptions();
    const first = { ...userSession(), id: "session-1" };
    const second = { ...userSession(), id: "session-2" };
    const workspace = tab("tab-1", first.id);
    workspace.layout = splitPane(
      leaf(first.id),
      first.id,
      "right",
      second.id,
    );
    workspace.focusedId = first.id;
    options.activeTab = workspace;
    options.tabsRef.current = [workspace];
    options.sessionsRef.current = [first, second];
    const get = mount(options);
    await act(async () => get().onClosePane(first.id));

    expect(options.persistSession).toHaveBeenCalledWith(first);
    const tabs = applyLastUpdate(options.setTabs, [workspace]) as WorkspaceTab[];
    expect(tabs[0].focusedId).toBe(second.id);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
    expect(options.refreshHistory).toHaveBeenCalledWith("/project");
  });

  it("clears the active tab when its last session pane closes", async () => {
    const options = makeOptions();
    const session = userSession();
    const workspace = tab("tab-1", session.id);
    options.activeTab = workspace;
    options.tabsRef.current = [workspace];
    options.sessionsRef.current = [session];
    const get = mount(options);
    await act(async () => get().onClosePane(session.id));

    expect(options.persistSession).toHaveBeenCalledWith(session);
    expect(options.onCloseTab).not.toHaveBeenCalled();
    expect(options.displayedTabNavigation.current.select).toHaveBeenCalledWith(
      "tab-2",
    );
  });

  it("closes inactive title tabs directly", async () => {
    const options = makeOptions();
    options.tabsRef.current = [tab("tab-1"), tab("tab-2")];
    const get = mount(options);
    await act(async () => get().onCloseTitleTab("tab-2"));

    expect(options.closeMonoView).toHaveBeenCalled();
    expect(options.onCloseTab).toHaveBeenCalledWith("tab-2");
  });

  it("leaves the mono view alone when the inset layout keeps the title tab", async () => {
    const options = makeOptions();
    options.insetLayoutRef.current = true;
    const workspace = tab("tab-1");
    options.activeTab = workspace;
    options.tabsRef.current = [workspace];
    const get = mount(options);
    await act(async () => get().onCloseTitleTab("tab-1"));

    expect(options.closeMonoView).not.toHaveBeenCalled();
    expect(options.onCloseTab).not.toHaveBeenCalled();
  });
});
