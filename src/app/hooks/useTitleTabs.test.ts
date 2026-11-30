// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { newSession, type Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { newTab } from "../../features/workspace/model/layout";
import {
  appViewTabId,
  type AppView,
} from "../../features/workspace/model/appViewTabs";
import { useTitleTabs } from "./useTitleTabs";

type Options = Parameters<typeof useTitleTabs>[0];

let root: Root;
let container: HTMLDivElement;

function tab(id: string, sessionId: string): WorkspaceTab {
  return { ...newTab(sessionId), id };
}

function locatedSession(): Session {
  return { ...newSession("opencode", "/project"), busy: true };
}

function makeOptions(overrides: Partial<Options> = {}) {
  const session = locatedSession();
  return {
    deckProjectTabs: [tab("tab-1", session.id)],
    sessions: [session],
    dirtyFiles: new Set<string>(),
    unseenFinishedIds: new Set<string>(),
    insetLayout: false,
    openAppViews: [] as AppView[],
    notesEnabled: true,
    shownMonoTabs: [] as string[],
    sidebarCwd: "/project",
    titleTabOrder: [] as string[],
    settingsOpen: false,
    monoCovers: false,
    monoViewTabId: undefined,
    activeAppView: undefined,
    tabProjectsRef: { current: new Map<string, string>() },
    ...overrides,
  } satisfies Options;
}

function mount(options: Options) {
  let api!: ReturnType<typeof useTitleTabs>;
  function Probe() {
    api = useTitleTabs(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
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

describe("useTitleTabs", () => {
  it("projects the deck's workspace tabs", () => {
    const options = makeOptions();
    const get = mount(options);

    expect(get().titleTabs.map((entry) => entry.id)).toEqual(["tab-1"]);
    expect(options.tabProjectsRef.current.get("tab-1")).toBe("project");
  });

  it("adds the inset layout's open app views", () => {
    const options = makeOptions({
      insetLayout: true,
      openAppViews: ["search"],
    });
    const get = mount(options);

    expect(get().titleTabs.map((entry) => entry.id)).toEqual([
      "tab-1",
      appViewTabId("search"),
    ]);
  });

  it("honours the saved inset tab order", () => {
    const options = makeOptions({
      insetLayout: true,
      openAppViews: ["search"],
      titleTabOrder: [appViewTabId("search"), "tab-1"],
    });
    const get = mount(options);

    expect(get().titleTabs.map((entry) => entry.id)).toEqual([
      appViewTabId("search"),
      "tab-1",
    ]);
  });

  it("hides the lone blank workspace tab under a view", () => {
    const session = newSession("opencode", "/project");
    const options = makeOptions({
      deckProjectTabs: [tab("blank", session.id)],
      sessions: [session],
      insetLayout: true,
      openAppViews: ["search"],
      activeAppView: "search",
    });
    const get = mount(options);

    expect(get().titleTabs.map((entry) => entry.id)).toEqual([
      appViewTabId("search"),
    ]);
  });
});
