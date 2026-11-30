import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const defaultExecChild = async (
    _command: string,
    args: string[],
  ): Promise<string> =>
    args[0] === "service" ? "http://127.0.0.1:4096" : "opencode v2.1.2";
  return {
    harnessHttp: vi.fn(),
    execChild: vi.fn(defaultExecChild),
    defaultExecChild,
  };
});

vi.mock("../../core/child", () => ({
  bindOpenCodeService: vi.fn(async () => undefined),
  closeHarnessSse: vi.fn(),
  execChild: mocks.execChild,
  harnessHttp: mocks.harnessHttp,
  killChild: vi.fn(),
  openHarnessSse: vi.fn(),
  resolveOpenCodeBinary: vi.fn(async () => ({ path: "/usr/bin/opencode" })),
  unwatchChild: vi.fn(),
  watchSse: vi.fn(),
}));

vi.mock("./opencodeService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./opencodeService")>()),
}));

import { reconcileOpenCodeSession } from "./opencode";

type HarnessHttpOptions = { url: string; method?: string };

describe("reconcileOpenCodeSession", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
  });

  afterEach(() => {
    // One test forces an offline service. Without restoring the default, the
    // following tests pass for the wrong reason and depend on execution order.
    mocks.execChild.mockReset();
    mocks.execChild.mockImplementation(mocks.defaultExecChild);
  });

  it("reports alive with the running turn flagged when the session survives", async () => {
    mocks.harnessHttp.mockImplementation(async (opts: HarnessHttpOptions) => {
      if (opts.url.includes("/session/active")) {
        return {
          status: 200,
          body: JSON.stringify({ data: { ses_run: { type: "running" } } }),
        };
      }
      if (opts.url.includes("/session/ses_run")) {
        return {
          status: 200,
          body: JSON.stringify({ data: { id: "ses_run" } }),
        };
      }
      return { status: 204, body: "" };
    });

    await expect(
      reconcileOpenCodeSession({
        sessionId: "thread-1",
        providerSessionId: "ses_run",
        cwd: "/repo",
      }),
    ).resolves.toEqual({ state: "alive", active: true });
  });

  it("reports alive but idle when a different session is running", async () => {
    mocks.harnessHttp.mockImplementation(async (opts: HarnessHttpOptions) => {
      if (opts.url.includes("/session/active")) {
        return {
          status: 200,
          body: JSON.stringify({ data: { ses_other: { type: "running" } } }),
        };
      }
      return {
        status: 200,
        body: JSON.stringify({ data: { id: "ses_run" } }),
      };
    });

    await expect(
      reconcileOpenCodeSession({
        sessionId: "thread-1",
        providerSessionId: "ses_run",
        cwd: "/repo",
      }),
    ).resolves.toEqual({ state: "alive", active: false });
  });

  it("keeps a binding when the active-session probe fails", async () => {
    mocks.harnessHttp.mockImplementation(async (opts: HarnessHttpOptions) => {
      if (opts.url.includes("/session/active")) {
        return { status: 500, body: "boom" };
      }
      return {
        status: 200,
        body: JSON.stringify({ data: { id: "ses_run" } }),
      };
    });

    await expect(
      reconcileOpenCodeSession({
        sessionId: "thread-1",
        providerSessionId: "ses_run",
        cwd: "/repo",
      }),
    ).resolves.toEqual({ state: "alive", active: false });
  });

  it("reports missing only when the server answers 404 for the session", async () => {
    mocks.harnessHttp.mockImplementation(async (opts: HarnessHttpOptions) => {
      if (opts.url.includes("/session/active")) {
        return { status: 200, body: JSON.stringify({ data: {} }) };
      }
      return {
        status: 404,
        body: JSON.stringify({
          _tag: "SessionNotFoundError",
          sessionID: "ses_gone",
          message: "Session not found: ses_gone",
        }),
      };
    });

    await expect(
      reconcileOpenCodeSession({
        sessionId: "thread-1",
        providerSessionId: "ses_gone",
        cwd: "/repo",
      }),
    ).resolves.toEqual({ state: "missing", active: false });
  });

  it("never clears a binding on server failure or an unstarted service", async () => {
    // No running service: `service status` prints no url, and reconciliation
    // must not start one for a bookkeeping check.
    mocks.execChild.mockImplementation(async (_command, args) =>
      args.join(" ").includes("start") ? "" : "opencode service is not running",
    );
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({ data: { id: "ses_1" } }),
    });

    await expect(
      reconcileOpenCodeSession({
        sessionId: "thread-1",
        providerSessionId: "ses_1",
        cwd: "/repo",
      }),
    ).resolves.toEqual({ state: "offline", active: false });
    const calls = mocks.execChild.mock.calls;
    expect(calls.some(([, args]) => args.join(" ").includes("start"))).toBe(
      false,
    );
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });

  it("treats an unexpected server failure as offline", async () => {
    mocks.harnessHttp.mockResolvedValue({ status: 500, body: "boom" });
    await expect(
      reconcileOpenCodeSession({
        sessionId: "thread-1",
        providerSessionId: "ses_1",
        cwd: "/repo",
      }),
    ).resolves.toEqual({ state: "offline", active: false });
    // The service probe ran, so this is a failed check, not a cold machine.
    expect(mocks.harnessHttp).toHaveBeenCalled();
  });

  it("skips the network entirely without a provider session", async () => {
    await expect(
      reconcileOpenCodeSession({
        sessionId: "thread-1",
        providerSessionId: "   ",
        cwd: "/repo",
      }),
    ).resolves.toEqual({ state: "missing", active: false });
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });

  it("encodes the provider session id in the lookup url", async () => {
    mocks.harnessHttp.mockResolvedValue({ status: 204, body: "" });

    await reconcileOpenCodeSession({
      sessionId: "thread-1",
      providerSessionId: "ses/with space",
      cwd: "/repo",
    });

    const urls = mocks.harnessHttp.mock.calls.map(
      (call) => (call[0] as HarnessHttpOptions).url,
    );
    expect(urls).toEqual(
      expect.arrayContaining([
        expect.stringContaining("/session/ses%2Fwith%20space"),
      ]),
    );
  });
});
