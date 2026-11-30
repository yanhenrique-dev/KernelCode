import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { forgetHarnessSession } from "../../integrations/harness/core/registry";
import { killAllChildren } from "../../integrations/harness/core/child";
import { newSession } from "../../features/sessions/model/session";
import { newTab } from "../../features/workspace/model/layout";
import {
  abortQuit,
  askQuitConfirmation,
  closeBusyWindow,
  commitQuit,
  confirmReload,
  reapWindowRuntime,
  reportQuitPoll,
  setQuitWorkspace,
} from "./appLifecycle";
import type { DockSide } from "../../features/projects/model/projectTerminal";
import { closeConfirmRequest } from "../model/closeConfirm";
import { saveLocale } from "../../shared/lib/locale";
import {
  dialogsCurrent,
  dialogsResetForTests,
  dialogsSettle,
} from "../../shared/lib/dialogs";

// Dialog interfaces assert the English catalog. The node environment has no
// localStorage store and falls back to the system language, so the store is
// stubbed and the locale pinned.
const localeStore = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => localeStore.get(key) ?? null,
    setItem: (key: string, value: string) => void localeStore.set(key, value),
    removeItem: (key: string) => void localeStore.delete(key),
  });
  saveLocale("en");
});
afterEach(() => {
  dialogsResetForTests();
  vi.useRealTimers();
});
import {
  collectWorkspaceSnapshot,
  hydrateWorkspaceSnapshot,
  parseWorkspaceSnapshot,
} from "../../features/workspace/model/workspaceSnapshot";
import { loadWorkspaceSnapshot, saveWorkspaceSnapshot } from "../../features/sessions/data/sessionStore";
import { reconcileProjectReturn } from "../../features/projects/model/projectReturn";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("./windowTransferBootstrap", () => ({
  loadWindowTransfer: vi.fn().mockResolvedValue(null),
}));
vi.mock("../../features/sessions/data/sessionStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../features/sessions/data/sessionStore")>();
  return {
    ...actual,
    loadWorkspaceSnapshot: vi.fn().mockResolvedValue(null),
    listInFlightSessions: vi.fn().mockResolvedValue([]),
    listSessionsByProject: vi.fn().mockResolvedValue([]),
    getSession: vi.fn().mockResolvedValue(null),
  };
});
vi.mock("../../integrations/harness/core/registry", () => ({
  bindHarnessSession: vi.fn(),
  isLiveHarness: vi.fn(),
  forgetHarnessSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../integrations/harness/core/child", () => ({
  killAllChildren: vi.fn().mockResolvedValue(undefined),
}));

describe("project choices through lifecycle saves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadWorkspaceSnapshot).mockResolvedValue(null);
  });

  function workspace() {
    const sessions = ["a1", "a2", "b1", "b2"].map((id) => ({
      ...newSession("opencode", id.startsWith("a") ? "/alpha" : "/beta"),
      id,
    }));
    const tabs = sessions.map((session) => ({
      ...newTab(session.id),
      id: `tab-${session.id}`,
    }));
    const memory = new Map([
      ["/alpha", "a2"],
      ["/beta", "b2"],
    ]);
    return {
      sessions,
      tabs,
      memory,
      activeTabId: "tab-b2",
      projectCwd: "/beta",
    };
  }

  function lastSavedMemory() {
    const call = vi
      .mocked(invoke)
      .mock.calls.filter(([command]) => command === "workspace_set_snapshot")
      .at(-1);
    const args = call?.[1];
    const snapshot =
      args && typeof args === "object" && "snapshot" in args
        ? parseWorkspaceSnapshot(args.snapshot)
        : null;
    expect(snapshot).not.toBeNull();
    return snapshot
      ? hydrateWorkspaceSnapshot(snapshot, new Map())?.projectReturnMemory
      : undefined;
  }

  it("keeps both project choices in the final quit save after autosave", async () => {
    const state = workspace();
    const { handleQuitRequested, setQuitWorkspace } =
      await import("./appLifecycle");
    await saveWorkspaceSnapshot(
      collectWorkspaceSnapshot(
        state.tabs,
        state.sessions,
        state.activeTabId,
        state.projectCwd,
        state.memory,
      ),
    );
    const release = setQuitWorkspace(
      () => state.sessions,
      () => state.tabs,
      () => state.activeTabId,
      () => state.projectCwd,
      () => [],
      () => state.memory,
      vi.fn(),
    );
    try {
      await handleQuitRequested();
      expect([...(lastSavedMemory() ?? [])]).toEqual([...state.memory]);
      expect(
        vi
          .mocked(invoke)
          .mock.calls.filter(
            ([command]) => command === "workspace_set_snapshot",
          ),
      ).toHaveLength(2);
    } finally {
      release();
    }
  });

  it("reads committed selection from live getters before autosave", async () => {
    const state = workspace();
    const { handleQuitRequested, setQuitWorkspace } =
      await import("./appLifecycle");
    state.activeTabId = "tab-a1";
    state.projectCwd = "/alpha";
    const readMemory = () => reconcileProjectReturn(state);
    const release = setQuitWorkspace(
      () => state.sessions,
      () => state.tabs,
      () => state.activeTabId,
      () => state.projectCwd,
      () => [],
      readMemory,
      vi.fn(),
    );
    try {
      await handleQuitRequested();
      expect(lastSavedMemory()?.get("/alpha")).toBe("a1");
      expect(lastSavedMemory()?.get("/beta")).toBe("b2");
    } finally {
      release();
    }
  });

  it("preserves choices through unload persistence used by idle close", async () => {
    const state = workspace();
    const { persistQuitState } = await import("./appLifecycle");
    await persistQuitState(
      state.sessions,
      state.tabs,
      state.activeTabId,
      state.projectCwd,
      state.memory,
      "unload",
    );
    expect([...(lastSavedMemory() ?? [])]).toEqual([...state.memory]);
  });

  it("preserves choices when closing a busy window", async () => {
    const state = workspace();
    state.sessions[3].busy = true;
    const release = setQuitWorkspace(
      () => state.sessions,
      () => state.tabs,
      () => state.activeTabId,
      () => state.projectCwd,
      () => [],
      () => state.memory,
      vi.fn(),
    );
    try {
      await closeBusyWindow();
      expect([...(lastSavedMemory() ?? [])]).toEqual([...state.memory]);
      expect(invoke).toHaveBeenCalledWith("destroy_window");
    } finally {
      release();
    }
  });

  it("preserves resumed choices when quitting before App registers live getters", async () => {
    const state = workspace();
    state.sessions[0].worktreeCwd = "/alpha-worktrees/feature";
    vi.mocked(loadWorkspaceSnapshot).mockResolvedValue(
      collectWorkspaceSnapshot(
        state.tabs,
        state.sessions,
        state.activeTabId,
        state.projectCwd,
        state.memory,
      ),
    );
    const { handleQuitRequested } = await import("./appLifecycle");
    await handleQuitRequested();
    expect([...(lastSavedMemory() ?? [])]).toEqual([...state.memory]);
    const args = vi.mocked(invoke).mock.calls
      .filter(([command]) => command === "workspace_set_snapshot").at(-1)?.[1];
    const saved = args && typeof args === "object" && "snapshot" in args
      ? parseWorkspaceSnapshot(args.snapshot) : null;
    expect(saved?.sessions.find((session) => session.id === "a1")?.worktreeCwd)
      .toBe("/alpha-worktrees/feature");
  });
});

describe("closing a busy window", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function workspace() {
    const session = newSession("opencode", "C:/test");
    session.busy = true;
    session.blocks = [{ id: "user", role: "user", text: "test" }];
    const tab = newTab(session.id);
    const release = setQuitWorkspace(
      () => [session],
      () => [tab],
      () => tab.id,
      () => session.cwd,
      () => [],
      () => new Map(),
      vi.fn(),
    );
    return { session, release };
  }

  it("hides the window and keeps the turn when the dialog asks for the background", async () => {
    const { release } = workspace();
    try {
      const closing = closeBusyWindow();
      await vi.waitFor(() => expect(closeConfirmRequest()).not.toBeNull());
      closeConfirmRequest()!.settle("background");
      await closing;
      expect(invoke).toHaveBeenCalledWith("hide_window");
      expect(invoke).not.toHaveBeenCalledWith("destroy_window");
      // Nothing is reaped: the child keeps running behind the hidden window.
      expect(forgetHarnessSession).not.toHaveBeenCalled();
    } finally {
      release();
    }
  });

  it("stops only its sessions and destroys only its window", async () => {
    const { session, release } = workspace();
    try {
      const closing = closeBusyWindow();
      await vi.waitFor(() => expect(closeConfirmRequest()).not.toBeNull());
      closeConfirmRequest()!.settle("quit");
      await closing;
      // The three-choice app dialog answered; no second dialog is raised.
      expect(dialogsCurrent()).toBeNull();
      expect(forgetHarnessSession).toHaveBeenCalledWith("opencode", session.id);
      expect(killAllChildren).not.toHaveBeenCalled();
      expect(invoke).toHaveBeenCalledWith("destroy_window");
      expect(
        vi
          .mocked(invoke)
          .mock.calls.some(([command]) => command === "confirm_quit"),
      ).toBe(false);
    } finally {
      release();
    }
  });

  it("leaves the window and sessions running when closing is cancelled", async () => {
    const { release } = workspace();
    try {
      const closing = closeBusyWindow();
      await vi.waitFor(() => expect(closeConfirmRequest()).not.toBeNull());
      // Cancelling the app dialog must not raise a second one behind it.
      closeConfirmRequest()!.settle("cancel");
      await closing;
      expect(dialogsCurrent()).toBeNull();
      expect(forgetHarnessSession).not.toHaveBeenCalled();
      expect(killAllChildren).not.toHaveBeenCalled();
      expect(invoke).not.toHaveBeenCalled();
    } finally {
      release();
    }
  });
});

describe("coordinated quit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function busyWorkspace() {
    const session = newSession("opencode", "C:/test");
    session.busy = true;
    session.blocks = [{ id: "user", role: "user", text: "test" }];
    const tab = newTab(session.id);
    return setQuitWorkspace(
      () => [session],
      () => [tab],
      () => tab.id,
      () => session.cwd,
      () => [],
      () => new Map(),
      vi.fn(),
    );
  }

  function invokedWith(command: string) {
    return vi
      .mocked(invoke)
      .mock.calls.find(([name]) => name === command)?.[1];
  }

  it("reports this window's live turns to the coordinator", async () => {
    const release = busyWorkspace();
    try {
      await reportQuitPoll(7);
      expect(invokedWith("quit_poll_reply")).toEqual({ id: 7, inFlight: 1 });
    } finally {
      release();
    }
  });

  it("counts a running Inbox Ask, which cannot be resumed", async () => {
    const session = newSession("opencode", "C:/test");
    session.busy = true;
    session.inboxAsk = {
      key: "github:42",
      title: "PR needs review",
      url: "https://github.com/example/repo/pull/42",
      provider: "github",
    };
    const tab = newTab(session.id);
    const release = setQuitWorkspace(
      () => [session],
      () => [tab],
      () => tab.id,
      () => session.cwd,
      () => [],
      () => new Map(),
      vi.fn(),
    );
    try {
      await reportQuitPoll(1);
      expect(invokedWith("quit_poll_reply")).toEqual({ id: 1, inFlight: 1 });
    } finally {
      release();
    }
  });

  it("reports nothing from a window with no workspace yet", async () => {
    await reportQuitPoll(2);
    expect(invokedWith("quit_poll_reply")).toEqual({ id: 2, inFlight: 0 });
  });

  it("passes a declined dialog back as a refusal", async () => {
    const pending = askQuitConfirmation(3, 2);
    await vi.waitFor(() => expect(dialogsCurrent()).not.toBeNull());
    expect(dialogsCurrent()).toMatchObject({
      mode: "confirm",
      kind: "warning",
      title: "Quit KernelCode?",
      okLabel: "Quit",
      cancelLabel: "Cancel",
    });
    dialogsSettle(false);
    await pending;
    expect(invokedWith("quit_decision")).toEqual({ id: 3, confirmed: false });
  });

  it("asks once using the count from every window", async () => {
    const pending = askQuitConfirmation(4, 5);
    await vi.waitFor(() => expect(dialogsCurrent()).not.toBeNull());
    expect(dialogsCurrent()?.text).toContain("5");
    dialogsSettle(true);
    await pending;
    expect(invokedWith("quit_decision")).toEqual({ id: 4, confirmed: true });
    expect(dialogsCurrent()).toBeNull();
  });

  it("refuses the quit when no dialog host answers in time", async () => {
    vi.useFakeTimers();
    try {
      const pending = askQuitConfirmation(5, 2);
      await vi.advanceTimersByTimeAsync(10_000);
      await pending;
      expect(invokedWith("quit_decision")).toEqual({ id: 5, confirmed: false });
      expect(dialogsCurrent()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells the coordinator when a required quit write fails", async () => {
    const release = busyWorkspace();
    vi.mocked(invoke).mockImplementation((command) =>
      command === "workspace_set_snapshot"
        ? Promise.reject(new Error("disk full"))
        : Promise.resolve(undefined),
    );
    try {
      await commitQuit(6);
      expect(invokedWith("quit_ready")).toEqual({ id: 6, persisted: false });
    } finally {
      vi.mocked(invoke).mockResolvedValue(undefined);
      release();
    }
  });

  // The whole point of the handshake: no window exits on its own.
  it("persists and reports ready without exiting the app", async () => {
    const release = busyWorkspace();
    try {
      await commitQuit(9);
      expect(invokedWith("workspace_set_snapshot")).toBeDefined();
      expect(invokedWith("quit_ready")).toEqual({ id: 9, persisted: true });
      expect(
        vi
          .mocked(invoke)
          .mock.calls.some(([command]) => command === "confirm_quit"),
      ).toBe(false);
    } finally {
      release();
    }
  });
});

describe("quitting before App registers live getters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The boot resume is cached in module state; a clean module is needed for
    // the no-live-workspace branch to reload the snapshot.
    vi.resetModules();
  });

  it("reports an unpersisted quit when a booting-resume write fails", async () => {
    const session = newSession("opencode", "/alpha");
    const tab = newTab(session.id);
    const store = await import("../../features/sessions/data/sessionStore");
    vi.mocked(store.loadWorkspaceSnapshot).mockResolvedValue(
      collectWorkspaceSnapshot([tab], [session], tab.id, "/alpha", new Map()),
    );
    const { commitQuit } = await import("./appLifecycle");
    vi.mocked(invoke).mockImplementation((command) =>
      command === "workspace_set_snapshot"
        ? Promise.reject(new Error("disk full"))
        : Promise.resolve(undefined),
    );
    try {
      await commitQuit(11);
      expect(
        vi
          .mocked(invoke)
          .mock.calls.find(([command]) => command === "quit_ready")?.[1],
      ).toEqual({ id: 11, persisted: false });
    } finally {
      vi.mocked(invoke).mockResolvedValue(undefined);
    }
  });
});

describe("confirming reload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reloads without prompting when files are clean", async () => {
    await expect(confirmReload(false)).resolves.toBe(true);
    expect(dialogsCurrent()).toBeNull();
  });

  it("allows reload after unsaved changes are confirmed", async () => {
    const pending = confirmReload(true);
    await vi.waitFor(() => expect(dialogsCurrent()).not.toBeNull());
    expect(dialogsCurrent()).toMatchObject({
      mode: "confirm",
      kind: "warning",
      text: "Reload KernelCode and discard unsaved changes?",
      title: "Reload KernelCode?",
      okLabel: "Reload",
      cancelLabel: "Cancel",
    });
    dialogsSettle(true);
    await expect(pending).resolves.toBe(true);
  });

  it("cancels reload when unsaved changes are kept", async () => {
    const pending = confirmReload(true);
    await vi.waitFor(() => expect(dialogsCurrent()).not.toBeNull());
    dialogsSettle(false);
    await expect(pending).resolves.toBe(false);
  });
});

describe("remembering the terminal dock side across restarts", () => {
  // The lifecycle caches its boot resume in module state, and the suites
  // above have already consumed it — reset for a clean quit/restore cycle.
  beforeEach(() => {
    vi.resetModules();
  });

  function dockWorkspace(side: DockSide | null) {
    const sessions = ["a1"].map((id) => ({
      ...newSession("opencode", "/alpha"),
      id,
    }));
    const tabs = sessions.map((session) => ({
      ...newTab(session.id),
      id: `tab-${session.id}`,
    }));
    return {
      sessions,
      tabs,
      activeTabId: "tab-a1",
      projectCwd: "/alpha",
      side,
    };
  }

  async function lastSavedDockSide(): Promise<DockSide | undefined | null> {
    const { invoke } = await import("@tauri-apps/api/core");
    const call = vi
      .mocked(invoke)
      .mock.calls.filter(([command]) => command === "workspace_set_snapshot")
      .at(-1);
    const args = call?.[1];
    const snapshot =
      args && typeof args === "object" && "snapshot" in args
        ? parseWorkspaceSnapshot(args.snapshot)
        : null;
    expect(snapshot).not.toBeNull();
    return snapshot?.lastDockSide;
  }

  it("saves the chosen side on a coordinated quit", async () => {
    const state = dockWorkspace("right");
    const { handleQuitRequested, setQuitWorkspace } = await import(
      "./appLifecycle"
    );
    const release = setQuitWorkspace(
      () => state.sessions,
      () => state.tabs,
      () => state.activeTabId,
      () => state.projectCwd,
      () => [],
      () => new Map(),
      vi.fn(),
      () => state.side,
    );
    try {
      await handleQuitRequested();
      expect(await lastSavedDockSide()).toBe("right");
    } finally {
      release();
    }
  });

  it("saves the side through unload persistence used by reload and tray close", async () => {
    const state = dockWorkspace("left");
    const { persistQuitState } = await import("./appLifecycle");
    await persistQuitState(
      state.sessions,
      state.tabs,
      state.activeTabId,
      state.projectCwd,
      new Map(),
      "unload",
      [],
      "left",
    );
    expect(await lastSavedDockSide()).toBe("left");
  });

  it("keeps the restored side when quitting before App registers live getters", async () => {
    const state = dockWorkspace("left");
    const store = await import("../../features/sessions/data/sessionStore");
    vi.mocked(store.loadWorkspaceSnapshot).mockResolvedValue(
      collectWorkspaceSnapshot(
        state.tabs,
        state.sessions,
        state.activeTabId,
        state.projectCwd,
        new Map(),
        [],
        "left",
      ),
    );
    const { handleQuitRequested } = await import("./appLifecycle");
    await handleQuitRequested();
    expect(await lastSavedDockSide()).toBe("left");
  });
});

describe("reaping a window on unload", () => {
  it("leaves the children of another window running", async () => {
    // A reload or a window close is not a quit: kill_all_children stops every
    // harness in the process, so it must stay on the quit path only.
    abortQuit();
    await reapWindowRuntime([newSession("opencode", "/tmp/project")], [], []);
    expect(killAllChildren).not.toHaveBeenCalled();
  });
});
