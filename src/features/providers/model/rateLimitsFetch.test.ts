import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenCodeServiceStatus } from "../../../integrations/harness/providers/opencode/opencodeService";

const mocks = vi.hoisted(() => ({
  resolveOpenCodeBinary: vi.fn(async () => ({ path: "/fake/opencode" })),
  inspectOpenCodeService: vi.fn(
    async (): Promise<OpenCodeServiceStatus> => ({
      running: true,
      url: "http://127.0.0.1:4096",
      health: "healthy",
    }),
  ),
  harnessHttp: vi.fn(async () => ({ status: 200, body: "{}" })),
}));

vi.mock("../../../integrations/harness/core/child", () => ({
  resolveOpenCodeBinary: mocks.resolveOpenCodeBinary,
  harnessHttp: mocks.harnessHttp,
}));

vi.mock(
  "../../../integrations/harness/providers/opencode/opencodeService",
  () => ({
    inspectOpenCodeService: mocks.inspectOpenCodeService,
  }),
);

import { fetchOpencodeGoRateLimits } from "./rateLimitsFetch";

const GO_PAYLOAD = {
  location: { directory: "/repo" },
  data: {
    workspace: { id: "ws_1", usageURL: "https://opencode.ai/console/x" },
    go: {
      rolling: { percent: 42, limited: false, resetsAt: 1_700_000_000_000 },
      weekly: { percent: 30, limited: false, resetsAt: 1_700_100_000_000 },
      monthly: { percent: 12, limited: false, resetsAt: 1_700_200_000_000 },
    },
    budgets: [],
  },
};

beforeEach(() => {
  mocks.resolveOpenCodeBinary.mockClear();
  mocks.inspectOpenCodeService.mockReset();
  mocks.inspectOpenCodeService.mockResolvedValue({
    running: true,
    url: "http://127.0.0.1:4096",
    health: "healthy",
  });
  mocks.harnessHttp.mockReset();
  mocks.harnessHttp.mockResolvedValue({
    status: 200,
    body: JSON.stringify(GO_PAYLOAD),
  });
});

describe("fetchOpencodeGoRateLimits", () => {
  it("maps the service payload to the Go windows", async () => {
    const limits = await fetchOpencodeGoRateLimits();
    expect(limits.status).toBe("ok");
    expect(limits.session?.usedPercent).toBe(42);
    expect(limits.weekly?.usedPercent).toBe(30);
    expect(limits.monthly?.usedPercent).toBe(12);
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/experimental/usage/limits",
        method: "GET",
        opencodeAuth: true,
      }),
    );
  });

  it("reports not-connected when the service is not running", async () => {
    mocks.inspectOpenCodeService.mockResolvedValue({
      running: false,
      health: "unknown",
    });
    const limits = await fetchOpencodeGoRateLimits();
    expect(limits.status).toBe("unavailable");
    expect(limits.retryable).toBe(true);
    expect(limits.session).toBeNull();
  });

  it("treats a null data payload as no Go allowance, not an error", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({ location: { directory: "/repo" }, data: null }),
    });
    const limits = await fetchOpencodeGoRateLimits();
    expect(limits.status).toBe("unavailable");
    expect(limits.retryable).toBeFalsy();
  });

  it("treats a workspace without meters as no Go allowance, not an error", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: {
          workspace: { id: "ws_1", usageURL: "https://opencode.ai/console/x" },
          budgets: [],
        },
      }),
    });
    const limits = await fetchOpencodeGoRateLimits();
    expect(limits.status).toBe("unavailable");
    expect(limits.retryable).toBeFalsy();
  });

  it("reports an error when every meter is malformed", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: { go: { rolling: { limited: false } } },
      }),
    });
    const limits = await fetchOpencodeGoRateLimits();
    expect(limits.status).toBe("error");
  });

  it("reports unavailable on 401/403 and error on other failures", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({ status: 403, body: "{}" });
    const forbidden = await fetchOpencodeGoRateLimits();
    expect(forbidden.status).toBe("unavailable");
    expect(forbidden.retryable).toBe(true);
    mocks.harnessHttp.mockResolvedValueOnce({ status: 401, body: "{}" });
    const unauthorized = await fetchOpencodeGoRateLimits();
    expect(unauthorized.status).toBe("unavailable");
    expect(unauthorized.retryable).toBe(true);
    mocks.harnessHttp.mockResolvedValueOnce({ status: 500, body: "{}" });
    expect((await fetchOpencodeGoRateLimits()).status).toBe("error");
    mocks.harnessHttp.mockResolvedValueOnce({ status: 200, body: "nope" });
    expect((await fetchOpencodeGoRateLimits()).status).toBe("error");
  });

  it("reports an error when the response body is a JSON scalar", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({ status: 200, body: "null" });
    const limits = await fetchOpencodeGoRateLimits();
    expect(limits.status).toBe("error");
  });
});
