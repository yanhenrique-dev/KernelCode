// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { discordPresenceEnabled } from "../model/discordPresence";
import { DiscordPresenceSettings } from "./DiscordPresenceSettings";

const account = {
  id: "123456789",
  username: "nick",
  globalName: "Nick",
  avatar: "a".repeat(32),
};

type Status = {
  enabled: boolean;
  connected: boolean;
  reason?: string;
  user?: { id: string; username: string; globalName?: string; avatar?: string };
};

const bridge = vi.hoisted(() => ({
  status: vi.fn(async (): Promise<Status> => ({ enabled: true, connected: true })),
  subscribe: vi.fn(),
}));

vi.mock("../data/discordPresence", async (original) => ({
  ...(await original<typeof import("../data/discordPresence")>()),
  discordPresenceStatus: bridge.status,
  subscribeDiscordPresenceStatus: bridge.subscribe,
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "en");
  discordPresenceEnabled.save(true);
  bridge.status.mockClear().mockResolvedValue({
    enabled: true,
    connected: true,
    user: account,
  });
  bridge.subscribe.mockReset().mockImplementation(() => Promise.resolve(() => {}));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reads the status once and never starts a polling timer", async () => {
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  expect(bridge.status).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
  expect(bridge.subscribe).toHaveBeenCalledWith(expect.any(Function));
  expect(container.textContent).toContain("Nick");
  expect(container.querySelector('img[src*="cdn.discordapp.com"]')).not.toBeNull();
});

it("does not show the old connection status line", async () => {
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  expect(container.textContent).not.toContain("Connected to Discord");
  expect(container.textContent).not.toContain("Discord is not running");
});

it("updates the account when Rust emits a new status", async () => {
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  const onEvent = bridge.subscribe.mock.calls[0][0] as (status: {
    enabled: boolean;
    connected: boolean;
    user?: typeof account;
  }) => void;
  await act(async () => {
    onEvent({
      enabled: true,
      connected: true,
      user: { ...account, globalName: "Outro Nick" },
    });
  });

  expect(container.textContent).toContain("Outro Nick");
});

it("serves an animated avatar as a GIF", async () => {
  bridge.status.mockResolvedValue({
    enabled: true,
    connected: true,
    user: { ...account, avatar: "a_" + "b".repeat(32) },
  });
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  const image = container.querySelector("img");
  expect(image?.getAttribute("src")).toContain(".gif?size=64");
});

it("falls back to the first character of an emoji username", async () => {
  bridge.status.mockResolvedValue({
    enabled: true,
    connected: true,
    user: { id: "1", username: "🎉nick" },
  });
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  expect(container.querySelector("img")).toBeNull();
  expect(container.textContent).toContain("🎉");
});

it("shows an activity Discord rejected", async () => {
  bridge.status.mockResolvedValue({
    enabled: true,
    connected: true,
    user: account,
    reason: "Invalid Asset (4000)",
  });
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  expect(container.textContent).toContain("Discord refused the activity");
  expect(container.textContent).toContain("Invalid Asset (4000)");
});

it("shows the checking line while the status read is pending", async () => {
  bridge.status.mockImplementation(() => new Promise<Status>(() => {}));
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  expect(container.querySelector('[role="status"]')?.textContent).toContain(
    "Checking Discord",
  );
});

it("shows a distinct status line when the read fails", async () => {
  bridge.status.mockRejectedValue(new Error("bridge down"));
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  const line = container.querySelector('[role="status"]');
  expect(line?.textContent).toContain("Could not check Discord status");
  expect(line?.textContent).not.toContain("bridge down");
  expect(line?.textContent).not.toContain("Checking Discord");
});

it("maps a known not-running failure to the waiting line", async () => {
  bridge.status.mockRejectedValue(new Error("discord-not-running"));
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  const line = container.querySelector('[role="status"]');
  expect(line?.textContent).toContain("Discord is not running");
  expect(line?.textContent).not.toContain("discord-not-running");
});

it("keeps a pushed status over a slower initial read", async () => {
  let resolveRead!: (status: Status) => void;
  bridge.status.mockImplementation(
    () =>
      new Promise<Status>((resolve) => {
        resolveRead = resolve;
      }),
  );
  let onEvent!: (status: Status) => void;
  bridge.subscribe.mockImplementation((listener: (status: Status) => void) => {
    onEvent = listener;
    return Promise.resolve(() => {});
  });
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  await act(async () => {
    onEvent({
      enabled: true,
      connected: true,
      user: { ...account, globalName: "Live User" },
    });
  });
  await act(async () => {
    resolveRead({ enabled: true, connected: true, user: account });
    await Promise.resolve();
  });

  expect(container.textContent).toContain("Live User");
  expect(container.textContent).not.toContain("Nick");
});

it("shows the waiting line when Discord is not open", async () => {
  bridge.status.mockResolvedValue({
    enabled: true,
    connected: false,
    reason: "Discord IPC unavailable",
  });
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  const line = container.querySelector('[role="status"]');
  expect(line?.textContent).toContain("Discord is not running");
  expect(line?.textContent).not.toContain("Discord IPC unavailable");
});

it("shows the error line when the activity is rejected", async () => {
  bridge.status.mockResolvedValue({
    enabled: true,
    connected: true,
    user: account,
    reason: "Invalid Asset (4000)",
  });
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
  });
  await Promise.resolve();

  const line = container.querySelector('[role="status"]');
  expect(line?.textContent).toContain("Discord refused the activity");
  expect(line?.textContent).toContain("Invalid Asset (4000)");
});

it("disposes the status subscription on unmount", async () => {
  const off = vi.fn();
  bridge.subscribe.mockImplementation(() => Promise.resolve(off));
  await act(async () => {
    root.render(createElement(DiscordPresenceSettings));
    await Promise.resolve();
  });
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });

  expect(off).toHaveBeenCalled();
  root = createRoot(container);
});
