// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  readFlag,
  readJson,
  readNumber,
  readString,
  removeString,
  removeValueStrict,
  writeFlag,
  writeJson,
  writeJsonStrict,
  writeNumber,
  writeString,
  writeStringStrict,
  subscribeStorageFailures,
} from "./storage";

const KEY = "kernelcode.storageTest";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("strings and numbers", () => {
  it("round-trips a string and removes it", () => {
    expect(readString(KEY)).toBeNull();
    writeString(KEY, "value");
    expect(readString(KEY)).toBe("value");
    removeString(KEY);
    expect(readString(KEY)).toBeNull();
  });

  it("reads finite numbers and rejects the rest", () => {
    expect(readNumber(KEY)).toBeNull();
    writeNumber(KEY, 42);
    expect(readNumber(KEY)).toBe(42);
    localStorage.setItem(KEY, "12.5");
    expect(readNumber(KEY)).toBe(12.5);
    localStorage.setItem(KEY, "");
    expect(readNumber(KEY)).toBe(0);
    localStorage.setItem(KEY, "not-a-number");
    expect(readNumber(KEY)).toBeNull();
  });
});

describe("json", () => {
  it("round-trips a value", () => {
    writeJson(KEY, { enabled: true, ids: [1, 2] });
    expect(readJson(KEY, null)).toEqual({ enabled: true, ids: [1, 2] });
  });

  it("falls back when the key is absent or the text is invalid", () => {
    expect(readJson(KEY, { fallback: true })).toEqual({ fallback: true });
    localStorage.setItem(KEY, "not json");
    expect(readJson(KEY, "fallback")).toBe("fallback");
    localStorage.setItem(KEY, "null");
    expect(readJson(KEY, "fallback")).toBe("fallback");
  });

  it("lets strict writes and removals reach the caller", () => {
    writeJsonStrict(KEY, { saved: true });
    expect(readJson(KEY, null)).toEqual({ saved: true });
    writeStringStrict(KEY, "raw");
    expect(readString(KEY)).toBe("raw");
    removeValueStrict(KEY);
    expect(readString(KEY)).toBeNull();
  });
});

describe("flags", () => {
  it("distinguishes unset from false", () => {
    expect(readFlag(KEY)).toBeNull();
    writeFlag(KEY, true);
    expect(readFlag(KEY)).toBe(true);
    writeFlag(KEY, false);
    expect(readFlag(KEY)).toBe(false);
  });

  it("accepts the legacy true spellings", () => {
    localStorage.setItem(KEY, "1");
    expect(readFlag(KEY)).toBe(true);
    localStorage.setItem(KEY, "true");
    expect(readFlag(KEY)).toBe(true);
    localStorage.setItem(KEY, "TRUE");
    expect(readFlag(KEY)).toBe(false);
  });
});

describe("storage unavailable", () => {
  it("falls back on every read", () => {
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("private mode");
    });

    expect(readString(KEY)).toBeNull();
    expect(readNumber(KEY)).toBeNull();
    expect(readJson(KEY, "fallback")).toBe("fallback");
    expect(readFlag(KEY)).toBeNull();
  });

  it("drops writes instead of throwing", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    expect(() => writeString(KEY, "value")).not.toThrow();
    expect(() => writeNumber(KEY, 1)).not.toThrow();
    expect(() => writeJson(KEY, {})).not.toThrow();
    expect(() => writeFlag(KEY, true)).not.toThrow();
  });

  it("drops removals instead of throwing", () => {
    vi.spyOn(localStorage, "removeItem").mockImplementation(() => {
      throw new Error("private mode");
    });

    expect(() => removeString(KEY)).not.toThrow();
  });

  it("keeps strict writes and removals throwing", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });
    expect(() => writeJsonStrict(KEY, {})).toThrow("quota exceeded");
    expect(() => writeStringStrict(KEY, "value")).toThrow("quota exceeded");

    vi.spyOn(localStorage, "removeItem").mockImplementation(() => {
      throw new Error("private mode");
    });
    expect(() => removeValueStrict(KEY)).toThrow("private mode");
  });
});

describe("write failures", () => {
  it("reports a failed write and stops after unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStorageFailures(listener);
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    writeString(KEY, "value");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toBe(KEY);
    unsubscribe();
    writeString(KEY, "value");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("reports a strict write before letting the error through", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStorageFailures(listener);
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });

    expect(() => writeStringStrict(KEY, "value")).toThrow("quota");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toBe(KEY);
    unsubscribe();
  });

  it("reports a value that cannot be serialized instead of throwing", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStorageFailures(listener);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    expect(() => writeJson(KEY, cyclic)).not.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toBe(KEY);
    unsubscribe();
  });
});
