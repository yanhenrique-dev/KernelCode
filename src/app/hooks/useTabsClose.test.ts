// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { useTabsClose } from "./useTabsClose";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

vi.mock("../../features/terminal/model/terminalClose", () => ({
  confirmCloseTerminals: vi.fn(() => Promise.resolve(true)),
}));

type Api = ReturnType<typeof useTabsClose>;
type Options = Parameters<typeof useTabsClose>[0];

let root: Root;
let container: HTMLDivElement;

function tab(id: string): WorkspaceTab {
  return {
    kind: "session",
    id,
    layout: { type: "leaf", id: `session-${id}` },
    focusedId: `session-${id}`,
    editorPanes: [],
    terminalPanes: [],
  };
}

function makeOptions(overrides: Partial<Options> = {}) {
  const navigation: DisplayedTabNavigation = {
    tabs: [tab("tab-1"), tab("tab-2")] as unknown as DisplayedTabNavigation["tabs"],
    activeId: "tab-1",
    select: vi.fn(),
  };
  const defaults = {
    tabsRef: { current: [tab("tab-1"), tab("tab-2")] },
    sessionsRef: { current: [] as Session[] },
    activeTabIdRef: { current: "tab-1" },
    dirtyFilesRef: { current: new Set<string>() },
    displayedTabNavigation: { current: navigation },
    insetLayoutRef: { current: false },
    tabCloseScope: "workspace" as const,
    tabWorktreeOf: () => null,
    setTabs: vi.fn(),
    setDirtyFiles: vi.fn(),
    setActiveTabId: vi.fn(),
    activateTab: vi.fn(),
    persistSession: vi.fn(),
    rememberRemoteSession: vi.fn(),
    rememberRemotePendingWorktree: vi.fn(),
    refreshHistory: vi.fn(),
    sidebarCwd: "/project",
    confirmDiscard: vi.fn(() => Promise.resolve(true)),
  } satisfies Options;
  return Object.assign(defaults, overrides);
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useTabsClose(options);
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

describe("useTabsClose", () => {
  it("closes an inactive tab without changing the active one", async () => {
    const options = makeOptions();
    const get = mount(options);
    await act(async () => get().onCloseTab("tab-2"));
    const tabs = applyLastUpdate(options.setTabs, options.tabsRef.current);
    expect(tabs).toEqual([tab("tab-1")]);
    expect(options.activateTab).not.toHaveBeenCalled();
    expect(options.refreshHistory).toHaveBeenCalledWith("/project");
  });

  it("selects the neighbour after closing the active tab", async () => {
    const options = makeOptions();
    const get = mount(options);
    await act(async () => get().onCloseTab("tab-1"));
    const tabs = applyLastUpdate(options.setTabs, options.tabsRef.current);
    expect(tabs).toEqual([tab("tab-2")]);
    expect(options.displayedTabNavigation.current.select).toHaveBeenCalledWith(
      "tab-2",
    );
    expect(options.activateTab).not.toHaveBeenCalled();
  });

  it("honours a cancelled unsaved confirmation", async () => {
    const options = makeOptions({
      confirmDiscard: vi.fn(() => Promise.resolve(false)),
    });
    const file = { id: "file-1", path: "/project/a.ts", cwd: "/project" };
    const closing = tab("tab-1");
    closing.editorPanes = [{ id: "pane-1", files: [file], activeFileId: file.id }];
    options.tabsRef.current = [closing, tab("tab-2")];
    options.dirtyFilesRef.current = new Set(["file-1"]);
    const get = mount(options);
    await act(async () => get().onCloseTab("tab-1"));
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("closes a set of tabs and activates the fallback", async () => {
    const options = makeOptions();
    options.tabsRef.current = [tab("tab-1"), tab("tab-2"), tab("tab-3")];
    options.activeTabIdRef.current = "tab-1";
    const get = mount(options);
    await act(async () => get().onCloseTabs(["tab-1", "tab-3"], "tab-2"));
    const tabs = applyLastUpdate(
      options.setTabs,
      options.tabsRef.current,
    ) as WorkspaceTab[];
    expect(tabs.map((entry) => entry.id)).toEqual(["tab-2"]);
    expect(options.activateTab).toHaveBeenCalledWith("tab-2");
  });

  it("closes every other tab around the active one", async () => {
    const options = makeOptions();
    options.tabsRef.current = [tab("tab-1"), tab("tab-2"), tab("tab-3")];
    const get = mount(options);
    await act(async () => get().onCloseOtherTabs());
    const tabs = applyLastUpdate(
      options.setTabs,
      options.tabsRef.current,
    ) as WorkspaceTab[];
    expect(tabs.map((entry) => entry.id)).toEqual(["tab-1"]);
  });
});
