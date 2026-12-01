import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() =>
  vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(
    async () => ({ path: "/usr/bin/harness" }),
  ),
);

vi.mock("../../../platform/tauri/invoke", () => ({
  invoke,
  isTauri: () => false,
}));

vi.mock("../../../features/providers/data/providerBinaryPaths", () => ({
  runtimeProviderBinaryPath: (provider: string) =>
    provider === "opencode" ? "/configured/opencode" : undefined,
}));

import {
  execChild,
  inspectHarnessBinary,
  resolveOpenCodeBinary,
} from "./child";

beforeEach(() => {
  invoke.mockClear();
});

describe("binary resolution cache", () => {
  it("shares an in-flight resolve and forgets it once settled", async () => {
    let settle!: (value: { path: string }) => void;
    invoke.mockImplementationOnce(
      () => new Promise((resolve) => (settle = resolve)),
    );

    const first = resolveOpenCodeBinary("/opt/concurrent");
    const second = resolveOpenCodeBinary("/opt/concurrent");
    expect(invoke).toHaveBeenCalledTimes(1);

    settle({ path: "/usr/bin/harness" });
    await expect(first).resolves.toEqual({ path: "/usr/bin/harness" });
    await expect(second).resolves.toEqual({ path: "/usr/bin/harness" });

    await resolveOpenCodeBinary("/opt/concurrent");
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});

describe("binary inspection", () => {
  it("runs the resolved binary and reports its semantic version", async () => {
    invoke
      .mockResolvedValueOnce({ path: "/usr/bin/harness" })
      .mockResolvedValueOnce("1.2.3\n");

    await expect(
      inspectHarnessBinary("opencode", "/opt/inspect"),
    ).resolves.toEqual({
      path: "/usr/bin/harness",
      version: "1.2.3",
    });
    expect(invoke).toHaveBeenNthCalledWith(1, "harness_resolve_configured", {
      provider: "opencode",
      binaryPath: "/opt/inspect",
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "harness_exec", {
      command: "/usr/bin/harness",
      args: ["--version"],
      cwd: undefined,
      binaryProvider: "opencode",
      binaryPath: "/opt/inspect",
    });
  });

  it("reports a missing version without throwing", async () => {
    invoke
      .mockResolvedValueOnce({ path: "/usr/bin/harness" })
      .mockResolvedValueOnce("unknown\n");

    await expect(
      inspectHarnessBinary("opencode", "/opt/no-version"),
    ).resolves.toEqual({
      path: "/usr/bin/harness",
      error: "CLI returned no valid version.",
    });
  });
});

describe("exec child", () => {
  it("passes the configured provider path when no override is given", async () => {
    invoke.mockResolvedValueOnce("");

    await execChild("/usr/bin/opencode", ["--version"], "/work", "opencode");

    expect(invoke).toHaveBeenCalledWith("harness_exec", {
      command: "/usr/bin/opencode",
      args: ["--version"],
      cwd: "/work",
      binaryProvider: "opencode",
      binaryPath: "/configured/opencode",
    });
  });

  it("lets an explicit override win over the provider path", async () => {
    invoke.mockResolvedValueOnce("");

    await execChild(
      "/usr/bin/opencode",
      ["--version"],
      undefined,
      "opencode",
      null,
    );

    expect(invoke).toHaveBeenCalledWith("harness_exec", {
      command: "/usr/bin/opencode",
      args: ["--version"],
      cwd: undefined,
      binaryProvider: "opencode",
      binaryPath: null,
    });
  });
});
