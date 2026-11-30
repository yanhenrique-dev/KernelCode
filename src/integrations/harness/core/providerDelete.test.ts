import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ProviderDeleteUnavailableError,
  providerDeleteFailure,
} from "./providerDelete";
import {
  deleteHarnessProviderSession,
  registerHarness,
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

describe("providerDeleteFailure", () => {
  it("flags a session whose harness could not be located", () => {
    const failure = providerDeleteFailure(
      new ProviderDeleteUnavailableError("opencode binary is missing"),
    );
    expect(failure).toEqual({
      unreachable: true,
      missingBaseUrl: true,
      detail: "opencode binary is missing",
    });
  });

  it("keeps the provider's own message for a retry", () => {
    const failure = providerDeleteFailure(
      new Error("provider returned HTTP 500"),
    );
    expect(failure.unreachable).toBe(true);
    expect(failure.missingBaseUrl).toBeUndefined();
    expect(failure.detail).toBe("provider returned HTTP 500");
  });

  it("reads a bare throw as a detail", () => {
    expect(providerDeleteFailure("offline").detail).toBe("offline");
  });
});

describe("deleteHarnessProviderSession", () => {
  afterEach(() => {
    resetHarnessRegistryForTests();
  });

  it("returns false when nothing is registered", async () => {
    expect(
      await deleteHarnessProviderSession("opencode", {
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
      }),
    ).toBe(false);
  });

  it("returns false for a harness without a provider delete", async () => {
    registerHarness(stub());
    expect(
      await deleteHarnessProviderSession("opencode", {
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
      }),
    ).toBe(false);
  });

  it("forwards the input to the adapter", async () => {
    const deleteProviderSession = vi.fn(async () => true);
    registerHarness(stub({ deleteProviderSession }));
    const input = {
      sessionId: "thread-1",
      providerSessionId: "session_9",
      cwd: "/repo",
    };
    await expect(
      deleteHarnessProviderSession("opencode", input),
    ).resolves.toBe(true);
    expect(deleteProviderSession).toHaveBeenCalledWith(input);
  });
});
