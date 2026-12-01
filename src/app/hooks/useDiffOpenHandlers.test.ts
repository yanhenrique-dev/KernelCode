// @vitest-environment happy-dom
import {
  act,
  createElement,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newTab, type WorkspaceTab } from "../../features/workspace/model/layout";
import type { Session } from "../../features/sessions/model/session";
import { useDiffOpenHandlers } from "./useDiffOpenHandlers";

const mocks = vi.hoisted(() => ({
  resolveOpenablePath: vi.fn(),
  rememberOpenedFile: vi.fn(),
}));

vi.mock("../../features/files/model/fileIndex", () => ({
  resolveOpenablePath: mocks.resolveOpenablePath,
  rememberOpenedFile: mocks.rememberOpenedFile,
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function tab(id: string, sessionId: string): WorkspaceTab {
  return { ...newTab(sessionId), id };
}

function editorPaths(tab: WorkspaceTab): string[] {
  return tab.editorPanes.flatMap((pane) => pane.files.map((file) => file.path));
}

let container: HTMLDivElement;
let root: Root;
let latest: ReturnType<typeof useDiffOpenHandlers> | null = null;
let currentTabs: WorkspaceTab[] = [];
let setActiveTabId: ((id: string) => void) | null = null;
let setTabsFromTest: Dispatch<SetStateAction<WorkspaceTab[]>> | null = null;

function Harness({ initialTabs }: { initialTabs: WorkspaceTab[] }) {
  const [activeTabId, setActive] = useState(initialTabs[0].id);
  const [tabs, setTabs] = useState(initialTabs);
  const gitCwdRef = useRef("/repo");
  const sessionsRef = useRef<Session[]>([]);
  const sidebarCwdRef = useRef("/repo");

  currentTabs = tabs;
  setActiveTabId = setActive;
  setTabsFromTest = setTabs;
  latest = useDiffOpenHandlers({
    activeTabId,
    gitCwdRef,
    sessionsRef,
    sidebarCwdRef,
    setTabs,
    setSidebarTab: () => {},
    setComposerFocused: () => {},
    setMonoShownSession: () => {},
    setMonoOverviewDocument: () => {},
    setMonoChangesRequest: () => {},
    setMonoOverviewTab: () => {},
    setMonoOverviewOpen: () => {},
  });
  return null;
}

async function mount(initialTabs: WorkspaceTab[]) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(Harness, { initialTabs })));
}

describe("useDiffOpenHandlers", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    mocks.resolveOpenablePath.mockReset();
    mocks.rememberOpenedFile.mockReset();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    latest = null;
    currentTabs = [];
    setActiveTabId = null;
    setTabsFromTest = null;
  });

  it("opens the resolved diff in the tab that is active when resolution finishes", async () => {
    const lookup = deferred<string | undefined>();
    mocks.resolveOpenablePath.mockReturnValueOnce(lookup.promise);
    await mount([tab("tab-a", "session-a"), tab("tab-b", "session-b")]);

    act(() => latest?.onOpenDiff("/repo/src/late.ts", undefined, undefined, true));
    await act(async () => {});
    act(() => setActiveTabId?.("tab-b"));
    await act(async () => lookup.resolve("/repo/src/late.ts"));

    expect(editorPaths(currentTabs[0])).toEqual([]);
    expect(editorPaths(currentTabs[1])).toEqual(["/repo/src/late.ts"]);
  });

  it("opens in the current tab after the original tab closes during resolution", async () => {
    const lookup = deferred<string | undefined>();
    mocks.resolveOpenablePath.mockReturnValueOnce(lookup.promise);
    await mount([tab("tab-a", "session-a"), tab("tab-b", "session-b")]);

    act(() => latest?.onOpenDiff("/repo/src/late.ts", undefined, undefined, true));
    await act(async () => {});
    act(() => {
      setTabsFromTest?.((prev) => prev.filter((entry) => entry.id !== "tab-a"));
      setActiveTabId?.("tab-b");
    });
    await act(async () => lookup.resolve("/repo/src/late.ts"));

    expect(currentTabs.map((entry) => entry.id)).toEqual(["tab-b"]);
    expect(editorPaths(currentTabs[0])).toEqual(["/repo/src/late.ts"]);
  });

  it("drops the open when the captured tab no longer exists", async () => {
    const lookup = deferred<string | undefined>();
    mocks.resolveOpenablePath.mockReturnValueOnce(lookup.promise);
    await mount([tab("tab-a", "session-a"), tab("tab-b", "session-b")]);

    act(() => latest?.onOpenDiff("/repo/src/late.ts", undefined, undefined, true));
    await act(async () => {});
    act(() => {
      setTabsFromTest?.((prev) => prev.filter((entry) => entry.id !== "tab-a"));
    });
    await act(async () => lookup.resolve("/repo/src/late.ts"));

    expect(currentTabs.map((entry) => entry.id)).toEqual(["tab-b"]);
    expect(editorPaths(currentTabs[0])).toEqual([]);
  });
});
