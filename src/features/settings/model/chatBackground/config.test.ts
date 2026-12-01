// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";
import { subscribeStorageFailures } from "../storage";
import {
  CHAT_BACKGROUND_CONFIG_KEY,
  isFutureChatBackgroundConfig,
  mergeChatBackgroundConfig,
  normalizeChatBackgroundConfig,
  parseChatBackgroundConfig,
  readChatBackgroundConfig,
  writeChatBackgroundConfig,
} from "./config";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("chat background config v1", () => {
  it("distinguishes missing, invalid, future and valid documents", () => {
    expect(parseChatBackgroundConfig(null).status).toBe("missing");
    expect(parseChatBackgroundConfig("{").status).toBe("invalid");
    expect(parseChatBackgroundConfig('{"v":2}').status).toBe("future");
    expect(parseChatBackgroundConfig('{"v":1}').status).toBe("ok");
    expect(parseChatBackgroundConfig('{"v":0}').status).toBe("invalid");
  });

  it("keeps a partial document and drops invalid fields", () => {
    const config = normalizeChatBackgroundConfig({
      v: 1,
      source: { kind: "image", path: "  /bg/a.png  " },
      opacity: { empty: 9, session: 0.2 },
      zoom: 12,
      focal: { x: 2, y: -1 },
      fit: "stretch",
      effect: "unknown",
    });
    expect(config).toEqual({
      v: 1,
      source: { kind: "image", path: "/bg/a.png" },
      opacity: { empty: 0.65, session: 0.2 },
      zoom: 4,
      focal: { x: 1, y: 0 },
    });
  });

  it("accepts every source kind and rejects malformed ones", () => {
    const gradient = normalizeChatBackgroundConfig({
      v: 1,
      source: {
        kind: "gradient",
        type: "linear",
        angle: 45,
        stops: [
          { at: 0, color: "#000000" },
          { at: 2, color: "red" },
          { at: 1, color: "#FFFFFF" },
        ],
      },
    });
    expect(gradient?.source).toEqual({
      kind: "gradient",
      type: "linear",
      angle: 45,
      stops: [
        { at: 0, color: "#000000" },
        { at: 1, color: "#ffffff" },
      ],
    });
    expect(
      normalizeChatBackgroundConfig({
        v: 1,
        source: { kind: "preset", id: " " },
      }),
    ).toEqual({ v: 1 });
    expect(
      normalizeChatBackgroundConfig({ v: 1, source: { kind: "nope" } }),
    ).toEqual({ v: 1 });
  });

  it("keeps the fixed-on-split flag and drops a non-boolean", () => {
    expect(
      normalizeChatBackgroundConfig({ v: 1, fixedOnSplit: true }),
    ).toEqual({ v: 1, fixedOnSplit: true });
    expect(
      normalizeChatBackgroundConfig({ v: 1, fixedOnSplit: "yes" }),
    ).toEqual({ v: 1 });
  });

  it("merges nested objects by key but replaces source atomically", () => {
    const merged = mergeChatBackgroundConfig(
      {
        v: 1,
        source: { kind: "image", path: "/a.png" },
        opacity: { empty: 0.3, session: 0.4 },
        focal: { x: 0.2 },
        adjust: { blur: 4, brightness: 1.2 },
      },
      {
        v: 1,
        source: { kind: "none" },
        opacity: { session: 0.5 },
        focal: { y: 0.8 },
        adjust: { contrast: 1.1 },
      },
    );
    expect(merged.source).toEqual({ kind: "none" });
    expect(merged.opacity).toEqual({ empty: 0.3, session: 0.5 });
    expect(merged.focal).toEqual({ x: 0.2, y: 0.8 });
    expect(merged.adjust).toEqual({ blur: 4, brightness: 1.2, contrast: 1.1 });
  });

  it("removes a tint that the patch explicitly reset", () => {
    const base = {
      v: 1 as const,
      adjust: { blur: 4, tint: { color: "#112233", amount: 0.5 } },
    };
    const reset = mergeChatBackgroundConfig(base, {
      v: 1,
      adjust: { tint: undefined },
    });
    expect(reset.adjust).not.toHaveProperty("tint");
    expect(reset.adjust?.blur).toBe(4);
  });

  it("keeps the stored tint when the patch does not mention it", () => {
    const base = {
      v: 1 as const,
      adjust: { tint: { color: "#112233", amount: 0.5 } },
    };
    const merged = mergeChatBackgroundConfig(base, {
      v: 1,
      adjust: { grain: 0.2 },
    });
    expect(merged.adjust?.tint).toEqual({ color: "#112233", amount: 0.5 });
  });

  it("never overwrites a configuration from a newer version", () => {
    localStorage.setItem(CHAT_BACKGROUND_CONFIG_KEY, '{"v":3,"future":true}');
    expect(isFutureChatBackgroundConfig({ v: 3 })).toBe(true);
    expect(readChatBackgroundConfig().status).toBe("future");
    expect(writeChatBackgroundConfig({ v: 1, fade: 1 })).toBe(false);
    expect(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY)).toBe(
      '{"v":3,"future":true}',
    );
  });

  it("writes a normalized document", () => {
    expect(writeChatBackgroundConfig({ v: 1, zoom: 99 })).toBe(true);
    expect(readChatBackgroundConfig()).toEqual({
      status: "ok",
      config: { v: 1, zoom: 4 },
    });
  });

  it("returns false and keeps the old document when the write fails", () => {
    localStorage.setItem(
      CHAT_BACKGROUND_CONFIG_KEY,
      JSON.stringify({ v: 1, fade: 0.5 }),
    );
    const listener = vi.fn();
    const unsubscribe = subscribeStorageFailures(listener);
    const originalSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (key === CHAT_BACKGROUND_CONFIG_KEY) throw new Error("quota exceeded");
      originalSetItem(key, value);
    });

    expect(writeChatBackgroundConfig({ v: 1, fade: 0.2 })).toBe(false);
    expect(listener).toHaveBeenCalledWith(
      CHAT_BACKGROUND_CONFIG_KEY,
      expect.any(Error),
    );
    expect(readChatBackgroundConfig()).toEqual({
      status: "ok",
      config: { v: 1, fade: 0.5 },
    });
    unsubscribe();
  });
});
