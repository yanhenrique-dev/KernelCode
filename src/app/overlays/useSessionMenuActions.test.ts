// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  newSession,
  type Session,
} from "../../features/sessions/model/session";
import { useSessionMenuActions } from "./useSessionMenuActions";

type Api = ReturnType<typeof useSessionMenuActions>;
type Options = Parameters<typeof useSessionMenuActions>[0];

let root: Root;
let container: HTMLDivElement;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function makeOptions(): Options {
  return {
    sessionsRef: { current: [] },
    loadedSessionCache: { current: new Map() },
    lastPersisted: { current: new Map() },
    linkedSessionUpdatesRef: { current: new Map() },
    sidebarCwd: "/project",
    workspaceNavigation: { cancel: vi.fn() },
    ensureOpenSession: vi.fn(async () => null),
    focusOpenSession: vi.fn(() => false),
    replaceBlankPaneWithSession: vi.fn(() => false),
    revealLinkedSessionUpdate: vi.fn(),
    appendTab: vi.fn(),
    invalidateLoadedSession: vi.fn(),
    persistSession: vi.fn(),
    refreshHistory: vi.fn(async () => undefined),
    onOpenMono: vi.fn(async () => undefined),
    setInspectedWorkerId: vi.fn(),
    setSessions: vi.fn(),
    setSearchViewOpen: vi.fn(),
    setInboxViewOpen: vi.fn(),
    setNotesViewOpen: vi.fn(),
    setAutomationsViewOpen: vi.fn(),
    setSettingsOpen: vi.fn(),
    setProjectCwd: vi.fn(),
    setActiveTabId: vi.fn(),
    setComposerFocused: vi.fn(),
  };
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useSessionMenuActions(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
}

function session(id: string, cwd: string): Session {
  return { ...newSession("opencode", cwd), id };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useSessionMenuActions", () => {
  it("keeps the last history selection when the first load resolves later", async () => {
    const options = makeOptions();
    const firstLoad = deferred<Session | null>();
    const secondLoad = deferred<Session | null>();
    options.ensureOpenSession = vi.fn((id: string) =>
      id === "a" ? firstLoad.promise : secondLoad.promise,
    );
    const get = mount(options);

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = get().onSelectHistorySession("a");
      second = get().onSelectHistorySession("b");
    });

    await act(async () => {
      secondLoad.resolve(session("b", "/project-b"));
      await second;
    });
    await act(async () => {
      firstLoad.resolve(session("a", "/project-a"));
      await first;
    });

    expect(options.focusOpenSession).toHaveBeenCalledTimes(1);
    expect(options.focusOpenSession).toHaveBeenCalledWith("b");
    expect(options.replaceBlankPaneWithSession).toHaveBeenCalledTimes(1);
    expect(options.replaceBlankPaneWithSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: "b" }),
    );
    expect(options.appendTab).toHaveBeenCalledTimes(1);
    const appended = vi.mocked(options.appendTab).mock.calls[0][0];
    expect(appended.focusedId).toBe("b");
    expect(options.setActiveTabId).toHaveBeenCalledTimes(1);
    expect(options.setActiveTabId).toHaveBeenCalledWith(appended.id);
    expect(options.setProjectCwd).toHaveBeenCalledTimes(1);
    expect(options.setProjectCwd).toHaveBeenCalledWith("/project-b");
    expect(options.workspaceNavigation.cancel).toHaveBeenCalledTimes(2);
  });

  it("drops a stale worker selection while its parent is still loading", async () => {
    const options = makeOptions();
    const worker = {
      ...session("worker", "/project-a"),
      orchestrationLeadId: "lead",
    };
    const firstLoad = deferred<Session | null>();
    const parentLoad = deferred<Session | null>();
    options.ensureOpenSession = vi.fn((id: string) => {
      if (id === "worker") return firstLoad.promise;
      if (id === "lead") return parentLoad.promise;
      return Promise.resolve(session("b", "/project-b"));
    });
    const get = mount(options);

    let first!: Promise<void>;
    act(() => {
      first = get().onSelectHistorySession("worker");
    });
    await act(async () => {
      firstLoad.resolve(worker);
      await Promise.resolve();
    });

    let second!: Promise<void>;
    act(() => {
      second = get().onSelectHistorySession("b");
    });
    await act(async () => {
      await second;
    });
    await act(async () => {
      parentLoad.resolve(session("lead", "/project-a"));
      await first;
    });

    expect(options.setInspectedWorkerId).not.toHaveBeenCalled();
    expect(options.appendTab).toHaveBeenCalledTimes(1);
    const appended = vi.mocked(options.appendTab).mock.calls[0][0];
    expect(appended.focusedId).toBe("b");
    expect(options.setActiveTabId).toHaveBeenCalledTimes(1);
    expect(options.setActiveTabId).toHaveBeenCalledWith(appended.id);
  });
});
