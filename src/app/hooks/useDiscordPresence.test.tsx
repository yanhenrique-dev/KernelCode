// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../features/sessions/model/session";
import {
  discordPresenceEnabled,
  discordPresenceProject,
  saveDiscordPresenceStyle,
} from "../../features/settings/model/discordPresence";
import { useDiscordPresence } from "./useDiscordPresence";

const bridge = vi.hoisted(() => ({
  setDiscordActivity: vi.fn(async () => undefined),
}));

vi.mock("../../features/settings/data/discordPresence", () => ({
  setDiscordActivity: bridge.setDiscordActivity,
  discordPresenceStatus: vi.fn(async () => ({
    enabled: true,
    connected: true,
  })),
}));

vi.mock("@tauri-apps/api/core", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/core")>()),
  isTauri: () => true,
}));

let root: Root;
let container: HTMLDivElement;

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: "session-1",
    cwd: "/work/Projeto",
    harness: "opencode",
    busy: true,
    blocks: [{ id: "u", role: "user", text: "run", startedAt: 1_000 }],
    ...overrides,
  } as Session;
}

function Probe({
  sessions,
  projectCwd = "/work/Projeto",
  active = true,
}: {
  sessions: readonly Session[];
  projectCwd?: string;
  active?: boolean;
}) {
  useDiscordPresence({ sessions, projectCwd, active });
  return null;
}

function render(
  sessions: readonly Session[],
  projectCwd?: string,
  active = true,
) {
  act(() =>
    root.render(
      createElement(Probe, {
        sessions,
        active,
        ...(projectCwd ? { projectCwd } : {}),
      }),
    ),
  );
}

function lastActivity() {
  const calls = bridge.setDiscordActivity.mock.calls as unknown as [
    unknown,
  ][];
  return calls.length ? calls[calls.length - 1][0] : undefined;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "en");
  discordPresenceEnabled.save(true);
  discordPresenceProject.save(false);
  saveDiscordPresenceStyle("working");
  bridge.setDiscordActivity.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  // The hidden-window test replaces this getter; tests run in one document.
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
});

describe("useDiscordPresence", () => {
  it("reports the running turn once with its start time", () => {
    render([session()]);

    expect(bridge.setDiscordActivity).toHaveBeenCalledTimes(1);
    expect(lastActivity()).toMatchObject({
      details: "Working",
      state: "In a session",
      startedAt: 1_000,
    });
  });

  it("drops the elapsed clock when the window goes idle", () => {
    render([session()]);
    expect(lastActivity()).toHaveProperty("startedAt", 1_000);

    act(() => vi.advanceTimersByTime(5 * 60_000));

    expect(lastActivity()).toMatchObject({ details: "Idle" });
    expect(lastActivity()).not.toHaveProperty("startedAt");
  });

  it("drops the elapsed clock when the turn ends", () => {
    render([session()]);
    expect(lastActivity()).toHaveProperty("startedAt", 1_000);

    render([session({ busy: false })]);

    expect(lastActivity()).not.toHaveProperty("startedAt");
  });

  it("does not invent a clock for a turn without a start time", () => {
    render([session({ blocks: [{ id: "u", role: "user", text: "run" }] })]);

    expect(lastActivity()).not.toHaveProperty("startedAt");
  });

  it("uses the newest turn when several sessions are busy", () => {
    render([
      session(),
      session({
        id: "session-2",
        blocks: [{ id: "u2", role: "user", text: "later", startedAt: 2_000 }],
      }),
    ]);

    expect(lastActivity()).toHaveProperty("startedAt", 2_000);
  });

  it("freezes the clock across re-renders when the start is ahead of now", () => {
    const future = Date.now() + 60_000;
    const blocks: Session["blocks"] = [
      { id: "u", role: "user", text: "run", startedAt: future },
    ];

    render([session({ blocks })]);
    const first = (lastActivity() as { startedAt?: number }).startedAt;
    bridge.setDiscordActivity.mockClear();

    render([session({ blocks })]);
    expect(bridge.setDiscordActivity).not.toHaveBeenCalled();
    expect(first).toBeLessThanOrEqual(Date.now());
  });

  it("does not move the clock with unrelated session updates", () => {
    render([session()]);
    expect(lastActivity()).toHaveProperty("startedAt", 1_000);
    bridge.setDiscordActivity.mockClear();

    render([
      session({ blocks: [{ id: "u", role: "user", text: "run", startedAt: 1_000 }] }),
    ]);
    expect(bridge.setDiscordActivity).not.toHaveBeenCalled();
  });

  it("clamps a future start time to now", () => {
    render([
      session({
        blocks: [
          { id: "u", role: "user", text: "run", startedAt: Date.now() + 60_000 },
        ],
      }),
    ]);

    expect(lastActivity()).toHaveProperty("startedAt", Date.now());
  });

  it("follows the start of a new turn", () => {
    render([session()]);
    expect(lastActivity()).toHaveProperty("startedAt", 1_000);

    render([
      session({
        blocks: [{ id: "u2", role: "user", text: "again", startedAt: 2_000 }],
      }),
    ]);

    expect(lastActivity()).toHaveProperty("startedAt", 2_000);
  });

  it("switches to the approval line while a card waits", () => {
    render([
      session({
        pendingQuestion: { requestId: 1, questions: [] },
      } as Partial<Session>),
    ]);

    expect(lastActivity()).toMatchObject({
      state: "Waiting for approval",
    });
  });

  it("reports a pending approval when no turn is busy", () => {
    render([
      session({
        busy: false,
        pendingQuestion: { requestId: 2, questions: [] },
      } as Partial<Session>),
    ]);

    expect(lastActivity()).toMatchObject({
      state: "Waiting for approval",
    });
    expect(lastActivity()).not.toHaveProperty("startedAt");
  });

  it("keeps the approval line when the window goes idle", () => {
    render([
      session({
        pendingQuestion: { requestId: 3, questions: [] },
      } as Partial<Session>),
    ]);
    act(() => vi.advanceTimersByTime(5 * 60_000));

    expect(lastActivity()).toMatchObject({
      details: "Idle",
      state: "Waiting for approval",
    });
    expect(lastActivity()).not.toHaveProperty("startedAt");
  });

  it("uses no project name when busy sessions span projects", () => {
    discordPresenceProject.save(true);
    render([
      session({ id: "one", cwd: "/work/Alpha" }),
      session({ id: "two", cwd: "/work/Beta" }),
    ]);

    expect(lastActivity()).toMatchObject({
      details: "Working",
      state: "In a session",
    });
  });

  it("includes the project name only when both switches allow it", () => {
    saveDiscordPresenceStyle("project");
    render([session()]);
    expect(lastActivity()).toMatchObject({ details: "Working on a project" });

    act(() => {
      discordPresenceProject.save(true);
    });
    act(() => {
      root.render(
        createElement(Probe, {
          sessions: [session()],
          projectCwd: "/work/Projeto",
        }),
      );
    });
    expect(lastActivity()).toMatchObject({ details: "Working on Projeto" });
  });

  it("turns idle after five minutes without interaction", () => {
    render([session({ busy: false })]);
    act(() => vi.advanceTimersByTime(5 * 60_000));

    expect(lastActivity()).toMatchObject({
      details: "Idle",
      state: "No active session",
    });
    expect(lastActivity()).not.toHaveProperty("startedAt");
  });

  it("keeps the project visible in the idle line", () => {
    discordPresenceProject.save(true);
    render([session({ busy: false })]);
    act(() => vi.advanceTimersByTime(5 * 60_000));

    expect(lastActivity()).toMatchObject({
      details: "Idle in Projeto",
      state: "No active session",
    });
  });

  it("turns idle at once when the window is hidden", () => {
    render([session()]);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(lastActivity()).toMatchObject({ details: "Idle" });
  });

  it("never repeats the application name in the details line", () => {
    saveDiscordPresenceStyle("branded");
    render([session()]);
    expect(lastActivity()).toMatchObject({ details: "Working" });
  });

  it("stays silent in a secondary window", () => {
    render([session()], undefined, false);
    expect(bridge.setDiscordActivity).not.toHaveBeenCalled();
  });

  it("clears the activity when the app disables or unmounts", () => {
    render([session()]);
    act(() => root.unmount());
    expect(lastActivity()).toBeNull();

    root = createRoot(container);
    render([session()]);
    act(() => {
      discordPresenceEnabled.save(false);
    });
    act(() => {
      root.render(createElement(Probe, { sessions: [session()] }));
    });
    expect(lastActivity()).toBeNull();
  });
});
