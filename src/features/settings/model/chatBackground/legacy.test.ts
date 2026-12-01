// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";
import { toBackgroundAdjust } from "./adjust";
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

type OldValues = Record<keyof typeof OLD, string>;

const OLD_VALUES: OldValues = {
  path: "/tmp/bg.png",
  opacity: "0.2",
  emptyOpacity: "0.3",
  sessionOpacity: "0.4",
  scope: "empty",
  fade: "0.8",
  effect: "ascii",
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

function seedOldKeys(values: Partial<OldValues> = OLD_VALUES) {
  for (const name of Object.keys(OLD) as (keyof typeof OLD)[]) {
    const value = values[name];
    if (value !== undefined) localStorage.setItem(OLD[name], value);
  }
}

function expectOldKeysRemoved() {
  for (const key of Object.values(OLD)) {
    expect(localStorage.getItem(key)).toBeNull();
  }
}

function expectOldKeysKept() {
  for (const key of Object.values(OLD)) {
    expect(localStorage.getItem(key)).not.toBeNull();
  }
}

describe("chat background document", () => {
  it("migrates the old keys into a v1 document before removing them", () => {
    seedOldKeys();
    const loaded = loadGlobalChatBackground();
    expect(loaded.status).toBe("ok");
    expect(loaded.config).toEqual({
      v: 1,
      source: { kind: "image", path: "/tmp/bg.png" },
      opacity: { empty: 0.3, session: 0.4 },
      scope: "empty",
      fade: 0.8,
      effect: "ascii",
    });
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? ""),
    ).toEqual(loaded.config);
    expectOldKeysRemoved();
  });

  it("uses the old global opacity for both scopes when specific keys are absent", () => {
    seedOldKeys({ path: "/tmp/bg.png", opacity: "0.2" });
    const loaded = loadGlobalChatBackground();
    expect(loaded.config.opacity).toEqual({ empty: 0.2, session: 0.2 });
    expectOldKeysRemoved();
  });

  it("keeps the old keys when the migrated document cannot be written", () => {
    seedOldKeys();
    const originalSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (key === CHAT_BACKGROUND_CONFIG_KEY) {
        throw new Error("quota exceeded");
      }
      originalSetItem(key, value);
    });

    const loaded = loadGlobalChatBackground();
    expect(loaded.status).toBe("ok");
    expect(loaded.config).toMatchObject({
      source: { kind: "image", path: "/tmp/bg.png" },
      opacity: { empty: 0.3, session: 0.4 },
      scope: "empty",
      fade: 0.8,
      effect: "ascii",
    });
    expect(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY)).toBeNull();
    expectOldKeysKept();
  });

  it("drops invalid old values instead of failing the migration", () => {
    seedOldKeys({
      ...OLD_VALUES,
      fade: "abc",
      scope: "nope",
      effect: "nope",
    });
    const loaded = loadGlobalChatBackground();
    expect(loaded.status).toBe("ok");
    expect(loaded.config).toEqual({
      v: 1,
      source: { kind: "image", path: "/tmp/bg.png" },
      opacity: { empty: 0.3, session: 0.4 },
    });
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? ""),
    ).toEqual(loaded.config);
    expectOldKeysRemoved();
  });

  it("lets the canonical document win over the old keys", () => {
    seedOldKeys();
    localStorage.setItem(
      CHAT_BACKGROUND_CONFIG_KEY,
      JSON.stringify({ v: 1, source: { kind: "none" }, effect: "dither" }),
    );
    const loaded = loadGlobalChatBackground();
    expect(loaded.config.effect).toBe("dither");
    expect(loaded.config.source).toEqual({ kind: "none" });
    expectOldKeysRemoved();
  });

  it("uses the empty document when no canonical config exists", () => {
    expect(loadGlobalChatBackground().config).toEqual({ v: 1 });
    expect(loadGlobalChatBackground().status).toBe("missing");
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
    expect(next?.opacity).toEqual({ empty: 0.5, session: 0.6 });
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? ""),
    ).toMatchObject({ opacity: { empty: 0.5, session: 0.6 } });
  });

  it("drops a tint reset from the stored document", () => {
    saveGlobalChatBackground({
      v: 1,
      adjust: { tint: { color: "#112233", amount: 0.5 } },
    });
    const next = saveGlobalChatBackground({
      v: 1,
      adjust: toBackgroundAdjust({
        blur: 0,
        brightness: 1,
        contrast: 1,
        saturation: 1,
        tint: { color: "#112233", amount: 0 },
        vignette: 0,
        grain: 0,
      }),
    });
    expect(next?.adjust).not.toHaveProperty("tint");
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? "").adjust,
    ).not.toHaveProperty("tint");
  });

  it("returns null when the merged document cannot be written", () => {
    saveGlobalChatBackground({ v: 1, fade: 0.5 });
    const originalSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (key === CHAT_BACKGROUND_CONFIG_KEY) throw new Error("quota exceeded");
      originalSetItem(key, value);
    });

    expect(saveGlobalChatBackground({ v: 1, fade: 0.2 })).toBeNull();
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? "").fade,
    ).toBe(0.5);
  });

  it("returns null when a replacement cannot be written", () => {
    saveGlobalChatBackground({ v: 1, fade: 0.5 });
    const originalSetItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (key === CHAT_BACKGROUND_CONFIG_KEY) throw new Error("quota exceeded");
      originalSetItem(key, value);
    });

    expect(replaceGlobalChatBackground({ v: 1, fade: 0.2 })).toBeNull();
    expect(
      JSON.parse(localStorage.getItem(CHAT_BACKGROUND_CONFIG_KEY) ?? "").fade,
    ).toBe(0.5);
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
