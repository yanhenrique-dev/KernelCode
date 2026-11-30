// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session } from "../../features/sessions/model/session";
import {
  leaf,
  leafIds,
  newTab,
  splitPane,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { useWorkspacePaneMutations } from "./useWorkspacePaneMutations";

type Api = ReturnType<typeof useWorkspacePaneMutations>;
type Options = Parameters<typeof useWorkspacePaneMutations>[0];

let root: Root;
let container: HTMLDivElement;

function tab(id: string, sessionId = `session-${id}`): WorkspaceTab {
  return { ...newTab(sessionId), id };
}

function makeOptions(overrides: Partial<Options> = {}) {
  const defaults = {
    activeTab: undefined as WorkspaceTab | undefined,
    tabsRef: { current: [] as WorkspaceTab[] },
    projectCwd: "/project",
    sessionDefaults: undefined,
    projectOfTab: () => undefined,
    closeMonoView: vi.fn(),
    activateTab: vi.fn(),
    onFocusPane: vi.fn(),
    setSessions: vi.fn(),
    setTabs: vi.fn(),
    setComposerFocused: vi.fn(),
    setProjectTerminalFocused: vi.fn(),
  } satisfies Options;
  return Object.assign(defaults, overrides);
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useWorkspacePaneMutations(options);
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

describe("useWorkspacePaneMutations", () => {
  it("splits the active tab into a new session pane", () => {
    const options = makeOptions();
    const active = tab("tab-1");
    options.activeTab = active;
    options.tabsRef.current = [active];
    const get = mount(options);

    act(() => get().onSplit("right"));

    const sessions = applyLastUpdate(options.setSessions, []) as Session[];
    expect(sessions).toHaveLength(1);
    const [split] = applyLastUpdate(
      options.setTabs,
      options.tabsRef.current,
    ) as WorkspaceTab[];
    expect(leafIds(split.layout)).toEqual(["session-tab-1", sessions[0].id]);
    expect(split.focusedId).toBe(sessions[0].id);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
  });

  it("reorders tabs through the workspace sorter", () => {
    const options = makeOptions();
    const tabs = [tab("a"), tab("b"), tab("c")];
    options.tabsRef.current = tabs;
    const get = mount(options);

    act(() => get().onReorderTabs(["c", "a", "b"]));

    const reordered = applyLastUpdate(options.setTabs, tabs) as WorkspaceTab[];
    expect(reordered.map((entry) => entry.id)).toEqual(["c", "a", "b"]);
  });

  it("moves a pane and focuses it", () => {
    const options = makeOptions();
    const active = tab("tab-1");
    active.layout = splitPane(leaf("a"), "a", "right", "b");
    options.tabsRef.current = [active];
    const get = mount(options);

    act(() => get().onMovePane("b", "a", "left"));

    const [moved] = applyLastUpdate(options.setTabs, [active]) as WorkspaceTab[];
    expect(leafIds(moved.layout)).toEqual(["b", "a"]);
    expect(moved.focusedId).toBe("b");
  });

  it("detaches a pane into a new tab", () => {
    const options = makeOptions();
    const source = tab("tab-1");
    source.layout = splitPane(leaf("a"), "a", "right", "b");
    const target = tab("tab-2");
    options.tabsRef.current = [source, target];
    const get = mount(options);

    act(() => get().onDetachPane("b", "tab-2", "after"));

    const tabs = applyLastUpdate(
      options.setTabs,
      options.tabsRef.current,
    ) as WorkspaceTab[];
    expect(tabs).toHaveLength(3);
    expect(tabs.at(-1)?.focusedId).toBe("b");
    expect(options.activateTab).toHaveBeenCalledWith(
      tabs.at(-1)?.id,
      "b",
    );
    expect(options.setProjectTerminalFocused).toHaveBeenCalledWith(false);
  });

  it("focuses the neighbour in a direction", () => {
    const options = makeOptions();
    const active = tab("tab-1");
    active.layout = splitPane(leaf("a"), "a", "right", "b");
    active.focusedId = "a";
    options.activeTab = active;
    options.tabsRef.current = [active];
    const get = mount(options);

    act(() => get().onFocusDir("right"));

    expect(options.onFocusPane).toHaveBeenCalledWith("b");
  });

  it("moves a split sash", () => {
    const options = makeOptions();
    const active = tab("tab-1");
    active.layout = splitPane(leaf("a"), "a", "right", "b");
    const split = active.layout;
    if (split.type !== "split") throw new Error("expected split");
    options.activeTab = active;
    options.tabsRef.current = [active];
    const get = mount(options);

    act(() => get().onRatio("tab-1", split.id, 0, 0.7));

    const [updated] = applyLastUpdate(
      options.setTabs,
      options.tabsRef.current,
    ) as WorkspaceTab[];
    expect(updated.layout.type).toBe("split");
    if (updated.layout.type === "split") {
      expect(updated.layout.sizes[0]).toBeGreaterThan(0.6);
    }
  });
});
