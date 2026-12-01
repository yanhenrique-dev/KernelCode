// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  newSession,
  type Session,
} from "../../features/sessions/model/session";
import { useSessionOpenActions } from "./useSessionOpenActions";

type Api = ReturnType<typeof useSessionOpenActions>;
type Options = Parameters<typeof useSessionOpenActions>[0];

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
    history: [],
    onLeaveInbox: vi.fn(),
    onSelectHistorySession: vi.fn(async () => undefined),
    ensureOpenSession: vi.fn(async () => null),
    onSubmit: vi.fn(() => true),
    closeAllViews: vi.fn(),
    closeFilePicker: vi.fn(),
    setSidebarTab: vi.fn(),
    setInboxViewOpen: vi.fn(),
    setNotesViewOpen: vi.fn(),
    setSearchViewOpen: vi.fn(),
    setSettingsOpen: vi.fn(),
    setProjectCwd: vi.fn(),
    setRecents: vi.fn(),
    setSessions: vi.fn(),
  };
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useSessionOpenActions(options);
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

describe("useSessionOpenActions", () => {
  it("keeps the last automation selection when the first load resolves later", async () => {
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
      first = get().onOpenAutomationSession("a");
      second = get().onOpenAutomationSession("b");
    });

    await act(async () => {
      secondLoad.resolve(session("b", "/project-b"));
      await second;
    });
    await act(async () => {
      firstLoad.resolve(session("a", "/project-a"));
      await first;
    });

    expect(options.onSelectHistorySession).toHaveBeenCalledTimes(1);
    expect(options.onSelectHistorySession).toHaveBeenCalledWith("b");
    expect(options.closeAllViews).toHaveBeenCalledTimes(1);
    expect(options.closeFilePicker).toHaveBeenCalledTimes(1);
    expect(options.setSidebarTab).toHaveBeenCalledTimes(1);
    expect(options.setSidebarTab).toHaveBeenCalledWith(
      "sessions",
      "/project-b",
    );
    expect(options.setProjectCwd).toHaveBeenCalledTimes(1);
    expect(options.setProjectCwd).toHaveBeenCalledWith("/project-b");
    expect(options.setRecents).toHaveBeenCalledTimes(1);
  });

  it("lets an inbox open cancel a pending automation load", async () => {
    const options = makeOptions();
    const pendingLoad = deferred<Session | null>();
    options.ensureOpenSession = vi.fn(() => pendingLoad.promise);
    const get = mount(options);

    let pending!: Promise<void>;
    act(() => {
      pending = get().onOpenAutomationSession("a");
    });
    act(() => get().onOpenInboxSession("inbox-b"));
    await act(async () => {
      pendingLoad.resolve(session("a", "/project-a"));
      await pending;
    });

    expect(options.onSelectHistorySession).toHaveBeenCalledTimes(1);
    expect(options.onSelectHistorySession).toHaveBeenCalledWith("inbox-b");
    expect(options.closeAllViews).not.toHaveBeenCalled();
    expect(options.closeFilePicker).not.toHaveBeenCalled();
    expect(options.setProjectCwd).not.toHaveBeenCalled();
    expect(options.setSidebarTab).toHaveBeenCalledTimes(1);
    expect(options.setSidebarTab).toHaveBeenCalledWith(
      "sessions",
      undefined,
    );
  });
});
