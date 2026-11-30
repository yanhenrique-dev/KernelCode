import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { McpConnection } from "../model/mcp";
import {
  clearMcpSettingsCache,
  getCachedMcpSettings,
  loadMcpSettings,
  subscribeMcpSettings,
} from "./mcpSettingsCache";

const invoke = vi.hoisted(() => vi.fn());
const listMcp = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../../../integrations/harness/providers/opencode/opencode", () => ({
  listOpenCodeMcp: listMcp,
}));

const configured: McpConnection[] = [
  {
    provider: "opencode",
    name: "docs",
    scope: "project",
    configPath: "/repo/.mcp.json",
    transport: "stdio",
  },
];

beforeEach(() => {
  clearMcpSettingsCache();
  invoke.mockReset();
  listMcp.mockReset();
  listMcp.mockRejectedValue(new Error("provider unavailable"));
});
afterEach(clearMcpSettingsCache);

it("publishes discovery and shares one request across consumers", async () => {
  invoke.mockImplementation(async () => structuredClone(configured));
  const onChange = vi.fn();
  const stop = subscribeMcpSettings("/repo", onChange);
  try {
    const [picker, settings] = await Promise.all([
      loadMcpSettings("/repo"),
      loadMcpSettings("/repo"),
    ]);
    expect(picker.servers[0].status).toBe("Configured");
    expect(settings.servers[0].name).toBe("docs");
    expect(invoke).toHaveBeenCalledTimes(1);
    // A cached snapshot answers repeat loads without another round trip.
    await loadMcpSettings("/repo");
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0]?.[0].servers[0].status).toBe("Configured");
  } finally {
    stop();
  }
});

it("marks disabled servers and keeps the discovery error out of `error`", async () => {
  invoke.mockImplementation(async () => [{ ...configured[0], enabled: false }]);
  await loadMcpSettings("/repo");
  expect(getCachedMcpSettings("/repo")?.servers[0].status).toBe("Disabled");
  expect(getCachedMcpSettings("/repo")?.error).toBe("");
});

it("reports a failed discovery and recovers on a forced refresh", async () => {
  invoke.mockRejectedValueOnce(new Error("discovery boom"));
  await loadMcpSettings("/repo");
  expect(getCachedMcpSettings("/repo")?.error).toContain("discovery boom");
  expect(getCachedMcpSettings("/repo")?.servers).toEqual([]);

  invoke.mockImplementation(async () => structuredClone(configured));
  await loadMcpSettings("/repo", true);
  expect(getCachedMcpSettings("/repo")?.error).toBe("");
  expect(getCachedMcpSettings("/repo")?.servers[0].name).toBe("docs");
});

it("uses the provider state when it answers", async () => {
  invoke.mockImplementation(async () => [
    ...structuredClone(configured),
    { ...configured[0], name: "broken", transport: "http" },
    { ...configured[0], name: "signin", transport: "http" },
    { ...configured[0], name: "starting", transport: "http" },
    { ...configured[0], name: "left-out", transport: "http" },
  ]);
  listMcp.mockResolvedValue([
    { name: "docs", status: "connected" },
    {
      name: "broken",
      status: "failed",
      error: "ECONNREFUSED 127.0.0.1:8080",
    },
    { name: "signin", status: "needs_auth", error: "oauth required" },
    { name: "starting", status: "pending" },
  ]);

  await loadMcpSettings("/repo");

  const servers = getCachedMcpSettings("/repo")?.servers ?? [];
  expect(servers.map((server) => [server.name, server.status])).toEqual([
    ["docs", "Connected"],
    ["broken", "Failed"],
    ["signin", "NeedsAuth"],
    ["starting", "Pending"],
    ["left-out", "Configured"],
  ]);
  expect(servers[1].error).toBe("ECONNREFUSED 127.0.0.1:8080");
  expect(servers[0].error).toBeUndefined();
  expect(listMcp).toHaveBeenCalledWith({ cwd: "/repo" });
});

it("keeps the file answer when the provider cannot be reached", async () => {
  invoke.mockImplementation(async () => structuredClone(configured));

  await loadMcpSettings("/repo");

  expect(getCachedMcpSettings("/repo")?.servers[0].status).toBe("Configured");
  expect(getCachedMcpSettings("/repo")?.error).toBe("");
});

it("does not start the provider when nothing is configured", async () => {
  invoke.mockImplementation(async () => []);

  await loadMcpSettings("/repo");

  expect(listMcp).not.toHaveBeenCalled();
  expect(getCachedMcpSettings("/repo")?.servers).toEqual([]);
});
