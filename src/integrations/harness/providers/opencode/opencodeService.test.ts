import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bindOpenCodeService: vi.fn(),
  execChild: vi.fn(),
  getInfo: vi.fn(),
}));

vi.mock("../../core/child", () => ({
  bindOpenCodeService: mocks.bindOpenCodeService,
  execChild: mocks.execChild,
}));

vi.mock("./opencodeClient", () => ({
  OpenCodeClient: class {
    getInfo() {
      return mocks.getInfo();
    }
  },
}));

import {
  inspectOpenCodeService,
  parseOpenCodeServiceUrl,
  resolveOpenCodeV2Service,
  resolveOpenCodeV2ServiceUrl,
} from "./opencodeService";
import { harnessMessage } from "../../core/messages";

describe("OpenCode v2 background service", () => {
  beforeEach(() => {
    mocks.bindOpenCodeService.mockReset();
    mocks.bindOpenCodeService.mockResolvedValue(undefined);
    mocks.execChild.mockReset();
    mocks.getInfo.mockReset();
    mocks.getInfo.mockResolvedValue({ version: "2.1.2", pid: 1234 });
  });

  it("parses only local service URLs", () => {
    expect(parseOpenCodeServiceUrl("http://127.0.0.1:49374\n")).toBe(
      "http://127.0.0.1:49374",
    );
    expect(parseOpenCodeServiceUrl("http://localhost:4096/")).toBe(
      "http://localhost:4096",
    );
    expect(parseOpenCodeServiceUrl("https://example.com:4096")).toBeNull();
  });

  it("uses an existing background service", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");

    await expect(
      resolveOpenCodeV2ServiceUrl("/opencode", "/repo"),
    ).resolves.toBe("http://127.0.0.1:49374");
    expect(mocks.execChild).toHaveBeenCalledOnce();
    expect(mocks.execChild).toHaveBeenCalledWith(
      "/opencode",
      ["service", "status"],
      "/repo",
      "opencode",
    );
  });

  it("starts the service when it is not running", async () => {
    mocks.execChild
      .mockRejectedValueOnce(new Error("not running"))
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce("http://127.0.0.1:49374");

    await expect(
      resolveOpenCodeV2ServiceUrl("/opencode", "/repo"),
    ).resolves.toBe("http://127.0.0.1:49374");
    expect(mocks.execChild.mock.calls.map(([, args]) => args)).toEqual([
      ["service", "status"],
      ["service", "start"],
      ["service", "status"],
    ]);
  });

  it("binds the service credential in Rust instead of reading it", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");

    await expect(
      resolveOpenCodeV2Service("/opencode", "/repo"),
    ).resolves.toEqual({
      url: "http://127.0.0.1:49374",
      version: "2.1.2",
    });
    expect(mocks.execChild.mock.calls.map(([, args]) => args)).toEqual([
      ["service", "status"],
    ]);
    expect(mocks.bindOpenCodeService).toHaveBeenCalledWith({
      url: "http://127.0.0.1:49374",
      binaryPath: "/opencode",
      cwd: "/repo",
    });
  });

  it("reports a localized error when the service has no password", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");
    mocks.bindOpenCodeService.mockRejectedValue(
      new Error("harness.opencode.no_service_password"),
    );

    await expect(
      resolveOpenCodeV2Service("/opencode", "/repo"),
    ).rejects.toThrow(
      harnessMessage("harness.opencode.no_service_password"),
    );
  });

  it("rejects a running service below the version floor", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");
    mocks.getInfo.mockResolvedValue({ version: "2.0.1", pid: 1234 });

    await expect(
      resolveOpenCodeV2Service("/opencode", "/repo"),
    ).rejects.toThrow(
      harnessMessage("harness.opencode.version_too_old", {
        version: "2.0.1",
        minimum: "2.1.0",
      }),
    );
  });

  it("keeps a service without the health endpoint on the CLI gate", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");
    mocks.getInfo.mockResolvedValue(undefined);

    await expect(
      resolveOpenCodeV2Service("/opencode", "/repo"),
    ).resolves.toEqual({
      url: "http://127.0.0.1:49374",
    });
    expect(mocks.execChild.mock.calls.map(([, args]) => args)).toEqual([
      ["service", "status"],
    ]);
  });

  it("restarts a stuck service once and reconnects", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");
    mocks.getInfo
      .mockRejectedValueOnce(new Error("fetch failed"))
      .mockResolvedValue({ version: "2.1.2", pid: 1234 });

    await expect(
      resolveOpenCodeV2Service("/opencode", "/repo"),
    ).resolves.toEqual({
      url: "http://127.0.0.1:49374",
      version: "2.1.2",
    });
    expect(mocks.execChild.mock.calls.map(([, args]) => args)).toEqual([
      ["service", "status"],
      ["service", "restart"],
      ["service", "status"],
    ]);
  });

  it("reports a localized error when the restart fails", async () => {
    mocks.execChild.mockImplementation((_path, args: string[]) => {
      if (args[0] === "service" && args[1] === "restart") {
        return Promise.reject(new Error("restart exploded"));
      }
      return Promise.resolve("http://127.0.0.1:49374\n");
    });
    mocks.getInfo.mockRejectedValue(new Error("fetch failed"));

    await expect(
      resolveOpenCodeV2Service("/opencode", "/repo"),
    ).rejects.toThrow(
      harnessMessage("harness.opencode.service_restart_failed", {
        detail: "restart exploded",
      }),
    );
    expect(
      mocks.execChild.mock.calls.filter(
        ([, args]) => args[0] === "service" && args[1] === "restart",
      ),
    ).toHaveLength(1);
  });

  it("reports an unhealthy service after a single failed restart", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");
    mocks.getInfo.mockRejectedValue(new Error("fetch failed"));

    await expect(
      resolveOpenCodeV2Service("/opencode", "/repo"),
    ).rejects.toThrow(harnessMessage("harness.opencode.service_unhealthy"));
    expect(
      mocks.execChild.mock.calls.filter(
        ([, args]) => args[0] === "service" && args[1] === "restart",
      ),
    ).toHaveLength(1);
  });

  it("explains a busy port when the service cannot start", async () => {
    mocks.execChild.mockImplementation((_path, args: string[]) => {
      if (args[0] === "service" && args[1] === "start") {
        return Promise.reject(new Error("EADDRINUSE: address already in use"));
      }
      return Promise.resolve("");
    });

    await expect(
      resolveOpenCodeV2ServiceUrl("/opencode", "/repo"),
    ).rejects.toThrow(
      harnessMessage("harness.opencode.service_port_busy", {
        detail: "EADDRINUSE: address already in use",
      }),
    );
  });
});

describe("OpenCode service inspection", () => {
  beforeEach(() => {
    mocks.bindOpenCodeService.mockReset();
    mocks.bindOpenCodeService.mockResolvedValue(undefined);
    mocks.execChild.mockReset();
    mocks.getInfo.mockReset();
    mocks.getInfo.mockResolvedValue({ version: "2.1.4", pid: 1234 });
  });

  it("reports the running server version and health", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");

    await expect(inspectOpenCodeService("/opencode", "/repo")).resolves.toEqual(
      {
        running: true,
        url: "http://127.0.0.1:49374",
        version: "2.1.4",
        health: "healthy",
      },
    );
    expect(mocks.execChild).toHaveBeenCalledOnce();
  });

  it("reports an unreachable service without throwing", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");
    mocks.getInfo.mockRejectedValue(new Error("fetch failed"));

    await expect(inspectOpenCodeService("/opencode", "/repo")).resolves.toEqual(
      {
        running: true,
        url: "http://127.0.0.1:49374",
        health: "unreachable",
      },
    );
  });

  it("reports an unsupported server without throwing", async () => {
    mocks.execChild.mockResolvedValue("http://127.0.0.1:49374\n");
    mocks.getInfo.mockResolvedValue({ version: "1.0.0", pid: 1234 });

    await expect(inspectOpenCodeService("/opencode", "/repo")).resolves.toEqual(
      {
        running: true,
        url: "http://127.0.0.1:49374",
        health: "unknown",
      },
    );
  });

  it("reports a stopped service without starting it", async () => {
    mocks.execChild.mockResolvedValue("");

    await expect(inspectOpenCodeService("/opencode", "/repo")).resolves.toEqual(
      { running: false, health: "unknown" },
    );
    expect(mocks.execChild.mock.calls.map(([, args]) => args)).toEqual([
      ["service", "status"],
    ]);
  });
});
