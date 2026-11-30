// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from "vitest";
import { CHAT_BACKGROUND_CONFIG_KEY } from "./config";
import {
  loadGlobalChatBackground,
  replaceGlobalChatBackground,
  saveGlobalChatBackground,
} from "./legacy";

const OLD = {
  path: "kernelcode.chatBackgroundPath",
  opacity: "kernelcode.chatBackgroundOpacity",
  emptyOpacity: "kernelcode.chatBackgroundEmptyOpacity",
  sessionOpacity: "kernelcode.chatBackgroundSessionOpacity",
  scope: "kernelcode.chatBackgroundScope",
  fade: "kernelcode.chatBackgroundFade",
  effect: "kernelcode.newThreadBackgroundEffect",
} as const;

afterEach(() => localStorage.clear());

function seedOldKeys() {
  for (const [key, value] of Object.entries(OLD)) {
    localStorage.setItem(key, value === OLD.effect ? "ascii" : "0.2");
  }
}

describe("chat background document", () => {
  it("ignores the old keys and removes them on read", () => {
    seedOldKeys();
    localStorage.setItem(
      CHAT_BACKGROUND_CONFIG_KEY,
      JSON.stringify({ v: 1, source: { kind: "none" }, effect: "dither" }),
    );
    const loaded = loadGlobalChatBackground();
    expect(loaded.config.effect).toBe("dither");
    expect(loaded.config.source).toEqual({ kind: "none" });
    for (const key of Object.values(OLD)) {
      expect(localStorage.getItem(key)).toBeNull();
    }
  });

  it("uses the empty document when no canonical config exists", () => {
    seedOldKeys();
    expect(loadGlobalChatBackground().config).toEqual({ v: 1 });
    expect(loadGlobalChatBackground().status).toBe("missing");
    for (const key of Object.values(OLD)) {
      expect(localStorage.getItem(key)).toBeNull();
    }
  });

  it("merges a change into the canonical config", () => {
    localStorage.setItem(
      CHAT_BACKGROUND_CONFIG_KEY,
      JSON.stringify({ v: 1, opacity: { session: 0.6 } }),
    );
    const next = saveGlobalChatBackground({
      v: 1,
      opacity: { empty: 0.5 },
    });
    expect(next.opacity).toEqual({ empty: 0.5, session: 0.6 });
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? ""),
    ).toMatchObject({ opacity: { empty: 0.5, session: 0.6 } });
  });

  it("replaces the whole document without inheriting missing fields", () => {
    saveGlobalChatBackground({
      v: 1,
      source: { kind: "image", path: "/bg/old.png" },
      scope: "all",
      fade: 0.5,
    });
    expect(
      replaceGlobalChatBackground({ v: 1, source: { kind: "none" } }),
    ).toEqual({ v: 1, source: { kind: "none" } });
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? ""),
    ).toEqual({ v: 1, source: { kind: "none" } });
  });

  it("leaves a future document untouched", () => {
    const future = '{"v":9,"unknown":"kept"}';
    localStorage.setItem(CHAT_BACKGROUND_CONFIG_KEY, future);
    expect(
      replaceGlobalChatBackground({ v: 1, source: { kind: "none" } }),
    ).toBeNull();
    saveGlobalChatBackground({ v: 1, effect: "scanlines" });
    expect(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY)).toBe(future);
    expect(loadGlobalChatBackground().status).toBe("future");
  });
});
