// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session } from "../../features/sessions/model/session";
import type {
  FilePaneTab,
  WorkspaceTab,
} from "../../features/workspace/model/layout";
import { useFilePaneClose } from "./useFilePaneClose";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

vi.mock("../../features/terminal/model/terminalClose", () => ({
  confirmCloseTerminal: vi.fn(() => Promise.resolve(true)),
  confirmCloseTerminals: vi.fn(() => Promise.resolve(true)),
}));

type Api = ReturnType<typeof useFilePaneClose>;
type Options = Parameters<typeof useFilePaneClose>[0];

let root: Root;
let container: HTMLDivElement;

function file(id: string): FilePaneTab {
  return { id, path: `/project/${id}.ts`, cwd: "/project" };
}

function tab(files = [file("file-1"), file("file-2")]): WorkspaceTab {
  return {
    kind: "session",
    id: "tab-1",
    layout: { type: "leaf", id: "session-1" },
    focusedId: "pane-1",
    editorPanes: [{ id: "pane-1", files, activeFileId: files[0].id }],
    terminalPanes: [],
  };
}

function makeOptions(overrides: Partial<Options> = {}) {
  const navigation: DisplayedTabNavigation = {
    tabs: [],
    activeId: "tab-1",
    select: vi.fn(),
  };
  const defaults = {
    tabsRef: { current: [tab()] },
    sessionsRef: { current: [{ id: "session-1" } as Session] },
    activeTabId: "tab-1",
    dirtyFilesRef: { current: new Set(["file-1"]) },
    displayedTabNavigation: { current: navigation },
    projectCwd: "/project",
    tabCloseScope: "project" as const,
    tabWorktreeOf: () => null,
    setTabs: vi.fn(),
    setSessions: vi.fn(),
    setDirtyFiles: vi.fn(),
    setComposerFocused: vi.fn(),
    onCloseTab: vi.fn(),
    confirmDiscard: vi.fn(() => Promise.resolve(true)),
  } satisfies Options;
  return Object.assign(defaults, overrides);
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useFilePaneClose(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
}

function applyLastUpdate(
  setter: (...args: any[]) => unknown,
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

describe("useFilePaneClose", () => {
  it("closes one file and activates its neighbour", async () => {
    const options = makeOptions();
    const get = mount(options);
    await act(async () => get().onCloseFile("pane-1", "file-1"));
    expect(options.confirmDiscard).toHaveBeenCalled();
    const tabs = applyLastUpdate(options.setTabs, [tab()]) as WorkspaceTab[];
    expect(tabs[0].editorPanes[0].files.map((entry) => entry.id)).toEqual([
      "file-2",
    ]);
    expect(tabs[0].editorPanes[0].activeFileId).toBe("file-2");
    const dirty = applyLastUpdate(
      options.setDirtyFiles,
      [...options.dirtyFilesRef.current],
    ) as unknown as Set<string>;
    expect(dirty.has("file-1")).toBe(false);
  });

  it("keeps the file when the discard confirmation is cancelled", async () => {
    const options = makeOptions({
      confirmDiscard: vi.fn(() => Promise.resolve(false)),
    });
    const get = mount(options);
    await act(async () => get().onCloseFile("pane-1", "file-1"));
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("closes every other file and keeps the target active", async () => {
    const options = makeOptions({
      tabsRef: { current: [tab([file("file-1"), file("file-2"), file("file-3")])] },
    });
    const get = mount(options);
    await act(async () => get().onCloseOtherFiles("pane-1", "file-1"));
    const tabs = applyLastUpdate(options.setTabs, [
      tab([file("file-1"), file("file-2"), file("file-3")]),
    ]) as WorkspaceTab[];
    expect(tabs[0].editorPanes[0].files.map((entry) => entry.id)).toEqual([
      "file-1",
    ]);
    expect(tabs[0].editorPanes[0].activeFileId).toBe("file-1");
  });

  it("leaves the other files when the discard confirmation is cancelled", async () => {
    const options = makeOptions({
      dirtyFilesRef: { current: new Set(["file-2", "file-3"]) },
      confirmDiscard: vi.fn(() => Promise.resolve(false)),
    });
    const get = mount(options);
    await act(async () => get().onCloseOtherFiles("pane-1", "file-1"));
    expect(options.setTabs).not.toHaveBeenCalled();
  });
});
