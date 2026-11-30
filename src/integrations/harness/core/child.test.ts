import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async () => ({ path: "/usr/bin/harness" })));

vi.mock("../../../platform/tauri/invoke", () => ({
  invoke,
  isTauri: () => false,
}));

vi.mock("../../../features/providers/data/providerBinaryPaths", () => ({
  runtimeProviderBinaryPath: () => undefined,
}));

import {
  configureChildBackend,
  hasHeadlessChildBackend,
  isCurrentChildExit,
  resolveOpenCodeBinary,
} from "./child";

beforeEach(() => {
  invoke.mockClear();
});

describe("child exit ownership", () => {
  it("accepts only the pid that is currently owned", () => {
    expect(isCurrentChildExit(10, 10)).toBe(true);
    expect(isCurrentChildExit(10, 11)).toBe(false);
  });

  it("rejects missing or invalid pids", () => {
    expect(isCurrentChildExit(undefined, 10)).toBe(false);
    expect(isCurrentChildExit(10, undefined)).toBe(false);
    expect(isCurrentChildExit(0, 0)).toBe(false);
    expect(isCurrentChildExit(-1, -1)).toBe(false);
  });
});

describe("binary resolution", () => {
  it("routes an explicit OpenCode path through the configured resolver", async () => {
    await expect(resolveOpenCodeBinary("/opt/opencode")).resolves.toEqual({
      path: "/usr/bin/harness",
    });
    expect(invoke).toHaveBeenCalledWith("harness_resolve_configured", {
      provider: "opencode",
      binaryPath: "/opt/opencode",
    });
  });

  it("uses the provider resolver when no path is configured", async () => {
    await resolveOpenCodeBinary(null);
    expect(invoke).toHaveBeenCalledWith("harness_resolve_opencode", undefined);
  });
});

describe("headless backend", () => {
  it("starts without a backend and accepts one", () => {
    expect(hasHeadlessChildBackend()).toBe(false);

    configureChildBackend({
      invoke: async <T>() => undefined as T,
      listen: async () => () => {},
    });

    expect(hasHeadlessChildBackend()).toBe(true);
  });
});
