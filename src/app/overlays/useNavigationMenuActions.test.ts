// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useNavigationMenuActions } from "./useNavigationMenuActions";

type Result = ReturnType<typeof useNavigationMenuActions>;
type Options = Parameters<typeof useNavigationMenuActions>[0];

let root: Root;
let container: HTMLDivElement;
let latest: Result | null = null;

function options(overrides: Partial<Options> = {}): Options {
  return {
    sessionsRef: { current: [] },
    tabsRef: { current: [] },
    activeTabIdRef: { current: "tab" },
    projectCwdRef: { current: "~" },
    monoViewIdRef: { current: null },
    removingSessionIds: { current: new Set() },
    loadedSessionCache: { current: new Map() },
    sessionLoads: { current: new Map() },
    activeSessionPrefetch: { current: null },
    sessionNavigationIdsRef: { current: [] },
    linkedSessionUpdatesRef: { current: new Map() },
    settingsOpen: false,
    searchViewOpen: false,
    inboxViewOpen: false,
    notesViewOpen: false,
    automationsViewOpen: false,
    loadStoredSession: vi.fn(() => Promise.resolve(null)),
    ensureOpenSession: vi.fn(() => Promise.resolve(null)),
    onSelectHistorySession: vi.fn(() => Promise.resolve()),
    onSelectRemoteSession: vi.fn(),
    onSelectProject: vi.fn(),
    onOpenMono: vi.fn(() => Promise.resolve()),
    onOpenSearch: vi.fn(),
    onOpenInbox: vi.fn(),
    onOpenNotes: vi.fn(),
    onOpenAutomations: vi.fn(),
    activateTab: vi.fn(),
    revealLinkedSessionUpdate: vi.fn(),
    onCloseSettings: vi.fn(),
    closeMonoView: vi.fn(),
    closeAllViews: vi.fn(),
    onVisitBack: vi.fn(),
    onVisitForward: vi.fn(),
    setSearchViewOpen: vi.fn(),
    setInboxViewOpen: vi.fn(),
    setNotesViewOpen: vi.fn(),
    setAutomationsViewOpen: vi.fn(),
    setSettingsOpen: vi.fn(),
    setTabs: vi.fn(),
    setComposerFocused: vi.fn(),
    ...overrides,
  };
}

function Probe(props: Options) {
  latest = useNavigationMenuActions(props);
  return null;
}

function render(opts: Options) {
  act(() => root.render(createElement(Probe, opts)));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  container.remove();
  latest = null;
});

describe("useNavigationMenuActions", () => {
  it("opens a Mono title tab", () => {
    const opts = options();
    render(opts);
    act(() => latest?.onSelectTitleTab("mono:m1"));
    expect(opts.onOpenMono).toHaveBeenCalledWith("m1");
    expect(opts.activateTab).not.toHaveBeenCalled();
  });

  it("opens an app view title tab through its navigation action", () => {
    const opts = options();
    render(opts);
    act(() => latest?.onSelectTitleTab("app-view:search"));
    expect(opts.onOpenSearch).toHaveBeenCalledOnce();
    expect(opts.activateTab).not.toHaveBeenCalled();
  });

  it("closes every surface before activating a workspace tab", () => {
    const opts = options();
    render(opts);
    act(() => latest?.onSelectTitleTab("tab-2"));
    expect(opts.setSettingsOpen).toHaveBeenCalledWith(false);
    expect(opts.setSearchViewOpen).toHaveBeenCalledWith(false);
    expect(opts.setInboxViewOpen).toHaveBeenCalledWith(false);
    expect(opts.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(opts.setAutomationsViewOpen).toHaveBeenCalledWith(false);
    expect(opts.activateTab).toHaveBeenCalledWith("tab-2");
  });

  it("backs out of the topmost surface before tab history", () => {
    const opts = options({ settingsOpen: true });
    render(opts);
    act(() => latest?.onRailBack());
    expect(opts.onCloseSettings).toHaveBeenCalledOnce();
    expect(opts.onVisitBack).not.toHaveBeenCalled();
  });
});
