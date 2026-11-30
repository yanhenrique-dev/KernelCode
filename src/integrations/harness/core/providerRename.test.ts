import { afterEach, describe, expect, it, vi } from "vitest";
import {
  registerHarness,
  renameHarnessProviderSession,
  resetHarnessRegistryForTests,
  type HarnessAdapter,
} from "./registry";

function stub(extra: Partial<HarnessAdapter> = {}): HarnessAdapter {
  return {
    id: "opencode",
    live: true,
    async sendTurn() {},
    async steerTurn() {},
    async cancelTurn() {},
    respondApproval() {},
    async stopSession() {},
    async forgetSession() {},
    bindSession() {},
    ...extra,
  };
}

describe("renameHarnessProviderSession", () => {
  afterEach(() => {
    resetHarnessRegistryForTests();
  });

  it("returns false when nothing is registered", async () => {
    expect(
      await renameHarnessProviderSession("opencode", {
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
        title: "Renamed",
      }),
    ).toBe(false);
  });

  it("returns false for a harness without provider rename", async () => {
    registerHarness(stub());
    expect(
      await renameHarnessProviderSession("opencode", {
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
        title: "Renamed",
      }),
    ).toBe(false);
  });

  it("forwards the input to the adapter", async () => {
    const renameProviderSession = vi.fn(async () => true);
    registerHarness(stub({ renameProviderSession }));
    const input = {
      sessionId: "thread-1",
      providerSessionId: "session_9",
      cwd: "/repo",
      title: "Renamed",
    };
    await expect(
      renameHarnessProviderSession("opencode", input),
    ).resolves.toBe(true);
    expect(renameProviderSession).toHaveBeenCalledWith(input);
  });
});
