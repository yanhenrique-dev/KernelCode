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

import { renameOpenCodeProviderSession } from "./opencode";

describe("renameOpenCodeProviderSession", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({ id: "session_9", title: "Renamed" }),
    });
    mocks.resolveOpenCodeV2Service.mockReset();
    mocks.resolveOpenCodeV2Service.mockResolvedValue({
      url: "http://127.0.0.1:4096",
    });
  });

  it("renames the session on the server through the bound credential", async () => {
    await expect(
      renameOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
        title: "  Renamed  ",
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
    expect(JSON.parse(call.body)).toEqual({ title: "Renamed" });
    expect(mocks.resolveOpenCodeV2Service).toHaveBeenCalledWith(
      expect.any(String),
      "/repo",
    );
  });

  it("does not touch the network without a provider session", async () => {
    await expect(
      renameOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "   ",
        cwd: "/repo",
        title: "Renamed",
      }),
    ).resolves.toBe(false);
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
    expect(mocks.resolveOpenCodeV2Service).not.toHaveBeenCalled();
  });

  it("ignores an empty title", async () => {
    await expect(
      renameOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
        title: "   ",
      }),
    ).resolves.toBe(false);
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });

  it("surfaces a provider failure", async () => {
    mocks.harnessHttp.mockResolvedValue({ status: 500, body: "boom" });
    await expect(
      renameOpenCodeProviderSession({
        sessionId: "thread-1",
        providerSessionId: "session_9",
        cwd: "/repo",
        title: "Renamed",
      }),
    ).rejects.toThrow("boom");
  });
});
