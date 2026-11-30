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

import { archiveOpenCodeProviderSession } from "./opencode";

describe("archiveOpenCodeProviderSession", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 200, body: "{}" });
    mocks.resolveOpenCodeV2Service.mockReset();
    mocks.resolveOpenCodeV2Service.mockResolvedValue({
      url: "http://127.0.0.1:4096",
    });
  });

  it("archives the session on the server through the bound credential", async () => {
    await expect(
      archiveOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
        archived: true,
      }),
    ).resolves.toBe(true);

    const call = mocks.harnessHttp.mock.calls[0][0] as {
      url: string;
      method: string;
      headers: Record<string, string>;
      body: string;
      opencodeAuth?: boolean;
    };
    expect(call.method).toBe("PATCH");
    expect(call.url).toBe(
      "http://127.0.0.1:4096/api/session/session_9?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    );
    expect(call.opencodeAuth).toBe(true);
    expect(call.headers.Authorization).toBeUndefined();
    expect(JSON.parse(call.body)).toEqual({ archived: true });
    expect(mocks.resolveOpenCodeV2Service).toHaveBeenCalledWith(
      expect.any(String),
      "/repo",
    );
  });

  it("restores an archived session", async () => {
    await archiveOpenCodeProviderSession({
      sessionId: "thread-1",
      providerSessionId: "session_9",
      cwd: "/repo",
      archived: false,
    });
    const call = mocks.harnessHttp.mock.calls[0][0] as { body: string };
    expect(JSON.parse(call.body)).toEqual({ archived: false });
  });

  it("does not touch the network without a provider session", async () => {
    await expect(
      archiveOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "   ",
        cwd: "/repo",
        archived: true,
      }),
    ).resolves.toBe(false);
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
    expect(mocks.resolveOpenCodeV2Service).not.toHaveBeenCalled();
  });

  it("surfaces a provider failure", async () => {
    mocks.harnessHttp.mockResolvedValue({ status: 500, body: "boom" });
    await expect(
      archiveOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
        archived: true,
      }),
    ).rejects.toThrow("boom");
  });
});
