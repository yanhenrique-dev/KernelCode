// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";
import {
  announceSessionFinished,
  probeNotificationPermission,
  announceSessionInput,
  notifySession,
  saveNotificationsEnabled,
  setWindowFocused,
} from "./notifications";
import { updateNotificationPreferences } from "../model/notificationPreferences";
import { newSession } from "../../sessions/model/session";
import { resetSoundCues } from "../../settings/model/sounds";

const { invoke, play } = vi.hoisted(() => ({ invoke: vi.fn(), play: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@foleyjs/core", () => ({ play, set: vi.fn(), unlock: vi.fn() }));
beforeEach(async () => {
  localStorage.clear();
  invoke.mockReset();
  play.mockClear();
  resetSoundCues();
  // The bridge is typed, but a probe must still answer with a real permission:
  // `undefined` would poison the module-level cache for every later test.
  invoke.mockImplementation(async (command: string) =>
    command === "notification_permission" ? "prompt" : undefined,
  );
  saveNotificationsEnabled(true);
  setWindowFocused(false);
  await probeNotificationPermission();
});

it("returns false without a banner or sound for a non-project path", async () => {
  const sent = await notifySession(
    newSession("opencode", "/"),
    "finished",
    false,
  );

  expect(sent).toBe(false);
  expect(
    invoke.mock.calls.filter(([command]) => command === "show_notification"),
  ).toEqual([]);
  expect(play).not.toHaveBeenCalled();
});

it("finishes without a banner or sound for a non-project path", async () => {
  await expect(
    announceSessionFinished(newSession("opencode", "/"), false),
  ).resolves.toBeUndefined();

  expect(
    invoke.mock.calls.filter(([command]) => command === "show_notification"),
  ).toEqual([]);
  expect(play).not.toHaveBeenCalled();
});

it("blocks every project banner, including approvals and questions, while muted", async () => {
  updateNotificationPreferences(["local:/private"], {
    mutedUntil: null,
  });
  const session = newSession("opencode", "/private");
  expect(await notifySession(session, "finished", false)).toBe(false);
  expect(
    await notifySession(session, { kind: "approval", requestId: 1 }, false),
  ).toBe(false);
  expect(
    await notifySession(session, { kind: "question", requestId: 2 }, false),
  ).toBe(false);
  expect(
    invoke.mock.calls.filter(([command]) => command === "show_notification"),
  ).toEqual([]);
});

it("does not deliver an input event observed during a mute after expiry", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  try {
    updateNotificationPreferences(["local:/private"], {
      mutedUntil: 2000,
    });
    const sent = notifySession(
      newSession("opencode", "/private"),
      { kind: "question", requestId: 1 },
      false,
    );
    vi.setSystemTime(3000);
    expect(await sent).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it("tags the banner with the event kind", async () => {
  const session = newSession("opencode", "/work");
  await notifySession(session, "finished", false);
  await notifySession(session, { kind: "question", requestId: 1 }, false);
  const kinds = invoke.mock.calls
    .filter(([command]) => command === "show_notification")
    .map(([, args]) => args.kind);
  expect(kinds).toEqual(["finished", "input"]);
});

it("plays the input cue only when the question banner is not sent", async () => {
  const session = newSession("opencode", "/work");
  const event = { kind: "question" as const, requestId: 1 };
  await announceSessionInput(session, event, false);
  expect(play).not.toHaveBeenCalled();

  invoke.mockRejectedValue(new Error("No native bridge"));
  await announceSessionInput(session, event, false);
  expect(play.mock.calls).toEqual([["ping", { volume: 0.75 }]]);

  updateNotificationPreferences(["local:/work"], { mutedUntil: null });
  await announceSessionInput(session, event, false);
  expect(play).toHaveBeenCalledTimes(1);
});

it("plays the cue when the banner is sent but the server does not handle sound", async () => {
  invoke.mockResolvedValue(false);
  await announceSessionFinished(newSession("opencode", "/work"), false);
  expect(play.mock.calls).toEqual([["success", { volume: 0.9 }]]);
});

it("keeps the cue silent when the server handles sound", async () => {
  invoke.mockResolvedValue(true);
  await announceSessionFinished(newSession("opencode", "/work"), false);
  expect(play).not.toHaveBeenCalled();
});

it("stays silent with notifications off even when the window is unfocused", async () => {
  saveNotificationsEnabled(false);
  setWindowFocused(false);
  const session = newSession("opencode", "/work");
  const banner = invoke.mock.calls.filter(
    ([command]) => command === "show_notification",
  ).length;
  await announceSessionFinished(session, false);
  expect(
    invoke.mock.calls.filter(([command]) => command === "show_notification"),
  ).toHaveLength(banner);
  expect(play).not.toHaveBeenCalled();
});

it("stays silent for a focused visible session", async () => {
  setWindowFocused(true);
  await announceSessionFinished(newSession("opencode", "/work"), true);
  expect(
    invoke.mock.calls.filter(([command]) => command === "show_notification"),
  ).toEqual([]);
  expect(play).not.toHaveBeenCalled();
});

it("falls back to the app cue when permission is denied", async () => {
  invoke.mockImplementation(async (command: string) => {
    if (command === "notification_permission") return "denied";
    return undefined;
  });
  await probeNotificationPermission();
  await announceSessionFinished(newSession("opencode", "/work"), false);
  expect(play.mock.calls).toEqual([["success", { volume: 0.9 }]]);
});
