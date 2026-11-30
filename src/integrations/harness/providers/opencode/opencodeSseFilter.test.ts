/**
 * The server-side event filter is opt-in. With it off, the stream URL is
 * unchanged; with it on, the subscription asks for exactly the types the
 * provider handles, and the delivered stream passes the same local drop
 * list as always.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  openHarnessSse: vi.fn(
    async (_sessionId: string, _url: string) => undefined,
  ),
  watchSse: vi.fn(),
  harnessHttp: vi.fn(async () => ({ status: 204, body: "" })),
  closeHarnessSse: vi.fn(async () => undefined),
  openCodeSseFilter: { enabled: false },
}));

vi.mock("../../core/child", () => ({
  closeHarnessSse: mocks.closeHarnessSse,
  harnessHttp: mocks.harnessHttp,
  openHarnessSse: mocks.openHarnessSse,
  watchSse: mocks.watchSse,
}));

vi.mock("../../../../features/settings/model/prefs", () => ({
  loadOpenCodeSseFilter: () => mocks.openCodeSseFilter.enabled,
}));

import { OpenCodeClient } from "./opencodeClient";

beforeEach(() => {
  mocks.openHarnessSse.mockClear();
  mocks.watchSse.mockReset();
  mocks.harnessHttp.mockClear();
  mocks.openCodeSseFilter.enabled = false;
});

async function subscribedUrl(): Promise<string> {
  const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
  const events: unknown[] = [];
  await client.subscribeEvents("filter-test", (event) => events.push(event));
  await client.closeEvents("filter-test");
  const [, url] = mocks.openHarnessSse.mock.calls[0] ?? [];
  return String(url);
}

describe("OpenCode SSE event filter", () => {
  it("requests the full firehose by default", async () => {
    const url = await subscribedUrl();
    expect(url).not.toContain("types=");
    expect(url).toContain("/api/event");
  });

  it("asks only for the types the provider handles when enabled", async () => {
    mocks.openCodeSseFilter.enabled = true;
    const url = await subscribedUrl();
    const params = new URL(url).searchParams;
    const types = params.getAll("types");
    expect(types).toContain("session.text.delta");
    expect(types).toContain("session.execution.succeeded");
    expect(types).toContain("permission.asked");
    expect(types).toContain("form.created");
    expect(types).not.toContain("provider.updated");
    expect(types).not.toContain("server.connected");
    expect(types).not.toContain("session.inbox.enqueued");
    expect(types.length).toBeGreaterThan(20);
  });
});
