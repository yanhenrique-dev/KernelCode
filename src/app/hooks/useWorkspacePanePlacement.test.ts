// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  newSession,
  type Session,
} from "../../features/sessions/model/session";
import { newTab, splitPane, type WorkspaceTab } from "../../features/workspace/model/layout";
import {
  applyPlaceSessionOnPane,
  applyPlaceTabOnPane,
} from "../../features/workspace/model/workspaceTabGroups";
import { useWorkspacePanePlacement } from "./useWorkspacePanePlacement";

vi.mock("../../features/workspace/model/workspaceTabGroups", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../features/workspace/model/workspaceTabGroups")
    >();
  return {
    ...actual,
    applyPlaceSessionOnPane: vi.fn(),
    applyPlaceTabOnPane: vi.fn(),
  };
});

type Api = ReturnType<typeof useWorkspacePanePlacement>;
type Options = Parameters<typeof useWorkspacePanePlacement>[0];

let root: Root;
let container: HTMLDivElement;

function tab(id: string, sessionId = `session-${id}`): WorkspaceTab {
  return { ...newTab(sessionId), id };
}

function locatedSession(cwd = "/project"): Session {
  return { ...newSession("opencode", cwd), busy: true };
}

function makeOptions(overrides: Partial<Options> = {}) {
  return {
    tabsRef: { current: [] as WorkspaceTab[] },
    sessionsRef: { current: [] as Session[] },
    projectCwdRef: { current: "/project" },
    lastPersisted: { current: new Map<string, string>() },
    tabCloseScope: "project" as const,
    ensureOpenSession: vi.fn(async () => null as Session | null),
    forgetHarnessSession: vi.fn(async () => undefined),
    setSessions: vi.fn(),
    setTabs: vi.fn(),
    setActiveTabId: vi.fn(),
    setProjectTerminalFocused: vi.fn(),
    setComposerFocused: vi.fn(),
    ...overrides,
  } satisfies Options;
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useWorkspacePanePlacement(options);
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

describe("useWorkspacePanePlacement", () => {
  it("loads a closed session before placing it", async () => {
    const options = makeOptions();
    const session = locatedSession();
    const workspace = tab("tab-1", "target-session");
    options.tabsRef.current = [workspace];
    options.sessionsRef.current = [locatedSession(), session];
    options.ensureOpenSession = vi.fn(async () => session);
    vi.mocked(applyPlaceSessionOnPane).mockReturnValue({
      tabs: [workspace],
      sessions: [session],
      activeTabId: workspace.id,
    });
    const get = mount(options);

    await act(async () =>
      get().onPlaceSessionOnPane(session.id, "target-session", "right"),
    );

    expect(options.ensureOpenSession).toHaveBeenCalledWith(session.id);
    expect(applyPlaceSessionOnPane).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: session.id,
        targetId: "target-session",
        edge: "right",
        replaceTarget: false,
      }),
    );
    expect(options.setSessions).toHaveBeenCalled();
    expect(options.setTabs).toHaveBeenCalled();
    expect(options.setActiveTabId).toHaveBeenCalledWith(workspace.id);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
  });

  it("replaces a blank target and forgets its harness session", async () => {
    const options = makeOptions();
    const blank = newSession("opencode", "/project");
    const session = locatedSession();
    const workspace = tab("tab-1", blank.id);
    options.tabsRef.current = [workspace];
    options.sessionsRef.current = [blank, session];
    options.ensureOpenSession = vi.fn(async () => session);
    options.lastPersisted.current.set(blank.id, "stale");
    vi.mocked(applyPlaceSessionOnPane).mockReturnValue({
      tabs: [workspace],
      sessions: [session],
      activeTabId: workspace.id,
    });
    const get = mount(options);

    await act(async () =>
      get().onPlaceSessionOnPane(session.id, blank.id, "left"),
    );

    expect(applyPlaceSessionOnPane).toHaveBeenCalledWith(
      expect.objectContaining({ replaceTarget: true }),
    );
    expect(options.lastPersisted.current.has(blank.id)).toBe(false);
    expect(options.forgetHarnessSession).toHaveBeenCalledWith(
      blank.harness,
      blank.id,
    );
  });

  it("ignores a session that cannot be loaded", async () => {
    const options = makeOptions();
    const workspace = tab("tab-1", "target-session");
    options.tabsRef.current = [workspace];
    const get = mount(options);

    await act(async () =>
      get().onPlaceSessionOnPane("missing", "target-session", "right"),
    );

    expect(applyPlaceSessionOnPane).not.toHaveBeenCalled();
    expect(options.setTabs).not.toHaveBeenCalled();
  });

  it("places a whole tab and follows its focused session", () => {
    const options = makeOptions();
    const source = tab("tab-1");
    source.layout = splitPane({ type: "leaf", id: "source" }, "source", "right", "b");
    const target = tab("tab-2");
    const session = locatedSession();
    options.tabsRef.current = [source, target];
    options.sessionsRef.current = [session];
    vi.mocked(applyPlaceTabOnPane).mockReturnValue({
      tabs: [target],
      sessions: [session],
      activeTabId: target.id,
      focusedId: session.id,
    });
    const get = mount(options);

    act(() => get().onPlaceTabOnPane(source.id, "session-tab-2", "bottom"));

    expect(applyPlaceTabOnPane).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceTabId: source.id,
        targetId: "session-tab-2",
        edge: "bottom",
      }),
    );
    expect(options.setActiveTabId).toHaveBeenCalledWith(target.id);
    expect(options.setComposerFocused).toHaveBeenCalledWith(true);
    expect(options.setProjectTerminalFocused).toHaveBeenCalledWith(false);
  });
});
