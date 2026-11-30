import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  harnessHttp: vi.fn(),
  resolveOpenCodeV2Service: vi.fn(),
}));

vi.mock("../../core/child", () => ({
  closeHarnessSse: vi.fn(),
  execChild: vi.fn(),
  harnessHttp: mocks.harnessHttp,
  killChild: vi.fn(),
  openHarnessSse: vi.fn(),
  resolveOpenCodeBinary: vi.fn(async () => ({ path: "/usr/bin/opencode" })),
  unwatchChild: vi.fn(),
  watchSse: vi.fn(),
}));

vi.mock("./opencodeService", () => ({
  resolveOpenCodeV2Service: mocks.resolveOpenCodeV2Service,
}));

import { ProviderDeleteUnavailableError } from "../../core/providerDelete";
import { deleteOpenCodeProviderSession } from "./opencode";

describe("deleteOpenCodeProviderSession", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 204, body: "" });
    mocks.resolveOpenCodeV2Service.mockReset();
    mocks.resolveOpenCodeV2Service.mockResolvedValue({
      url: "http://127.0.0.1:4096",
    });
  });

  it("deletes the session on the server through the bound credential", async () => {
    await expect(
      deleteOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
      }),
    ).resolves.toBe(true);

    const call = mocks.harnessHttp.mock.calls[0][0] as {
      url: string;
      method: string;
      headers: Record<string, string>;
      opencodeAuth?: boolean;
    };
    expect(call.method).toBe("DELETE");
    expect(call.url).toBe(
      "http://127.0.0.1:4096/api/session/session_9?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    );
    expect(call.opencodeAuth).toBe(true);
    expect(call.headers.Authorization).toBeUndefined();
    expect(mocks.resolveOpenCodeV2Service).toHaveBeenCalledWith(
      expect.any(String),
      "/repo",
    );
  });

  it("does not touch the network without a provider session", async () => {
    await expect(
      deleteOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "   ",
        cwd: "/repo",
      }),
    ).resolves.toBe(false);
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
    expect(mocks.resolveOpenCodeV2Service).not.toHaveBeenCalled();
  });

  it("treats an already deleted session as deleted", async () => {
    mocks.harnessHttp.mockResolvedValue({ status: 404, body: "not found" });
    await expect(
      deleteOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
      }),
    ).resolves.toBe(true);
  });

  it("surfaces a provider failure for the retry", async () => {
    mocks.harnessHttp.mockResolvedValue({ status: 500, body: "boom" });
    await expect(
      deleteOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
      }),
    ).rejects.toThrow("boom");
  });

  it("marks a session whose service cannot be resolved as disconnected", async () => {
    mocks.resolveOpenCodeV2Service.mockRejectedValue(
      new Error("opencode binary is missing"),
    );
    await expect(
      deleteOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
      }),
    ).rejects.toBeInstanceOf(ProviderDeleteUnavailableError);
  });
});
