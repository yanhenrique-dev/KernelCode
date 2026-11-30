// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { subscribeDiscordPresence } from "./discordPresence";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("propagates storage changes for every Discord preference", () => {
  const onChange = vi.fn();
  const off = subscribeDiscordPresence(onChange);

  for (const key of [
    "kernelcode.discordPresence",
    "kernelcode.discordPresenceProject",
    "kernelcode.discordPresenceApproval",
    "kernelcode.discordPresenceStyle",
  ]) {
    window.dispatchEvent(new StorageEvent("storage", { key }));
  }

  expect(onChange).toHaveBeenCalledTimes(4);
  off();
});
