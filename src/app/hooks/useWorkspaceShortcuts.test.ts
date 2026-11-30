// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  newSession,
  type Session,
} from "../../features/sessions/model/session";
import { useWorkspaceShortcuts } from "./useWorkspaceShortcuts";

const tauri = vi.hoisted(() => {
  const listeners = new Map<string, (event: unknown) => void>();
  return {
    listeners,
    listen: vi.fn((name: string, callback: (event: unknown) => void) => {
      listeners.set(name, callback);
      return Promise.resolve(() => {});
    }),
    getCurrentWindow: vi.fn(() => ({
      show: () => Promise.resolve(),
      unminimize: () => Promise.resolve(),
      setFocus: () => Promise.resolve(),
    })),
    invoke: vi.fn(() => Promise.resolve()),
  };
});

vi.mock("@tauri-apps/api/event", () => ({ listen: tauri.listen }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: tauri.getCurrentWindow,
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: tauri.invoke }));

let root: Root;
let container: HTMLDivElement;

function options() {
  const actions = {
    onNewFocused: vi.fn(),
    onArchiveFocusedSession: vi.fn(),
    onCloseOtherTabs: vi.fn(),
    onCloseAllTabs: vi.fn(),
    onCloseFocused: vi.fn(),
    onNext: vi.fn(),
    onPrev: vi.fn(),
    onVisitBack: vi.fn(),
    onVisitForward: vi.fn(),
    onActivate: vi.fn(),
    onSplit: vi.fn(),
    onFocusDir: vi.fn(),
    onToggleSidebar: vi.fn(),
    onToggleSessionSidebar: vi.fn(),
    onToggleMono: vi.fn(),
    onGoToFile: vi.fn(),
    onOpenCommandPalette: vi.fn(),
    onReload: vi.fn(),
    onFindInProject: vi.fn(),
    onOpenSearch: vi.fn(),
    onOpenInbox: vi.fn(),
    onOpenNotes: vi.fn(),
    pickProject: vi.fn(),
    onNewTerminal: vi.fn(),
    onNewTerminalTab: vi.fn(),
    onToggleProjectTerminal: vi.fn(),
    onNavigateSessionList: vi.fn(),
    onNavigateProjectList: vi.fn(),
    openSettings: vi.fn(),
    onOpenApprovalSession: vi.fn(),
  };
  const no = { current: false };
  return {
    actions,
    hook: {
      actions: { current: actions },
      sessionsRef: { current: [] as Session[] },
      toggleFullscreen: vi.fn(),
      searchViewOpen: no,
      inboxViewOpen: { current: false },
      notesViewOpen: no,
      automationsViewOpen: no,
      settingsOpen: no,
      filePickerOpen: no,
      whatsNewVersion: { current: null },
      insetLayout: no,
    },
  };
}

function mount(value: ReturnType<typeof options>) {
  function Probe() {
    useWorkspaceShortcuts(value.hook);
    return null;
  }
  act(() => root.render(createElement(Probe)));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  tauri.listeners.clear();
  tauri.listen.mockClear();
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

describe("useWorkspaceShortcuts", () => {
  it("dispatches the new-session shortcut", () => {
    const value = options();
    mount(value);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "t",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(value.actions.onNewFocused).toHaveBeenCalled();
  });

  it("dispatches the close-focused shortcut", () => {
    const value = options();
    mount(value);
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "w",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(value.actions.onCloseFocused).toHaveBeenCalled();
  });

  it("swallows tab, split and activate shortcuts while the Inbox is open", () => {
    const value = options();
    value.hook.inboxViewOpen.current = true;
    mount(value);
    const press = (key: string, init: KeyboardEventInit = {}) => {
      let prevented = false;
      act(() => {
        const event = new KeyboardEvent("keydown", {
          key,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
          ...init,
        });
        window.dispatchEvent(event);
        prevented = event.defaultPrevented;
      });
      return prevented;
    };

    expect(press("t")).toBe(true);
    expect(press("w")).toBe(true);
    expect(press("d")).toBe(true);
    expect(press("1")).toBe(true);
    expect(press("w", { shiftKey: true })).toBe(true);

    expect(value.actions.onNewFocused).not.toHaveBeenCalled();
    expect(value.actions.onCloseFocused).not.toHaveBeenCalled();
    expect(value.actions.onSplit).not.toHaveBeenCalled();
    expect(value.actions.onActivate).not.toHaveBeenCalled();
    expect(value.actions.onCloseAllTabs).not.toHaveBeenCalled();

    value.hook.inboxViewOpen.current = false;
    expect(press("t")).toBe(true);
    expect(value.actions.onNewFocused).toHaveBeenCalledTimes(1);
  });

  it("wires native menu events to the same actions", () => {
    const value = options();
    mount(value);
    act(() => tauri.listeners.get("new_tab")?.({}));
    expect(value.actions.onNewFocused).toHaveBeenCalled();
  });

  it("shows a hidden window before opening the notified session", async () => {
    const value = options();
    value.hook.sessionsRef.current = [
      { ...newSession("opencode", "/project"), id: "session-1" },
    ];
    const calls: string[] = [];
    const win = {
      show: vi.fn(() => {
        calls.push("show");
        return Promise.resolve();
      }),
      unminimize: vi.fn(() => {
        calls.push("unminimize");
        return Promise.resolve();
      }),
      setFocus: vi.fn(() => {
        calls.push("focus");
        return Promise.resolve();
      }),
    };
    tauri.getCurrentWindow.mockReturnValue(win as never);
    mount(value);
    await act(async () => {
      tauri.listeners.get("kernelcode:notification-click")?.({
        payload: "session-1",
      });
    });
    expect(calls).toEqual(["show", "unminimize", "focus"]);
    expect(value.actions.onOpenApprovalSession).toHaveBeenCalledWith(
      "session-1",
    );
  });
});
