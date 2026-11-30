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

import {
  checkOpenCodePluginUpdates,
  deleteOpenCodeSavedPermission,
  listOpenCodeConfig,
  listOpenCodePlugins,
  listOpenCodeSavedPermissions,
  updateOpenCodePlugins,
} from "./opencode";

function calls() {
  return mocks.harnessHttp.mock.calls.map(
    ([input]) =>
      input as {
        url: string;
        method: string;
        body: string;
        opencodeAuth?: boolean;
      },
  );
}

describe("the OpenCode service surfaces", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 200, body: "[]" });
    mocks.resolveOpenCodeV2Service.mockReset();
    mocks.resolveOpenCodeV2Service.mockResolvedValue({
      url: "http://127.0.0.1:4096",
    });
  });

  it("reads the config chain through the bound credential", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify([
        { type: "directory", path: "/home/user/.config/opencode" },
        { type: "document", path: "/repo/opencode.json", info: {} },
      ]),
    });
    await expect(listOpenCodeConfig({ cwd: "/repo" })).resolves.toEqual([
      { type: "directory", path: "/home/user/.config/opencode" },
      { type: "document", path: "/repo/opencode.json", info: {} },
    ]);
    const call = calls()[0]!;
    expect(call.url).toBe("http://127.0.0.1:4096/api/config?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo");
    expect(call.opencodeAuth).toBe(true);
  });

  it("lists the plugins and checks them for updates", async () => {
    await listOpenCodePlugins({ cwd: "/repo" });
    expect(calls()[0]!.url).toBe(
      "http://127.0.0.1:4096/api/plugin?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    );

    await checkOpenCodePluginUpdates({ cwd: "/repo", target: "some-plugin" });
    const check = calls()[1]!;
    expect(check.url).toBe(
      "http://127.0.0.1:4096/api/plugin/check?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    );
    expect(JSON.parse(check.body)).toEqual({ target: "some-plugin" });
  });

  it("updates the named plugins and skips an empty list", async () => {
    await updateOpenCodePlugins({ cwd: "/repo", targets: ["some-plugin"] });
    const call = calls()[0]!;
    expect(call.url).toBe(
      "http://127.0.0.1:4096/api/plugin/update?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    );
    expect(JSON.parse(call.body)).toEqual({ targets: ["some-plugin"] });

    await updateOpenCodePlugins({ cwd: "/repo", targets: [] });
    expect(calls()).toHaveLength(1);
  });

  it("reads and removes the saved permission rules", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        data: [
          {
            id: "perm_1",
            projectID: "proj_1",
            action: "external_directory",
            resource: "/home/user/*",
            time: { created: 1, updated: 2 },
          },
        ],
      }),
    });
    await expect(
      listOpenCodeSavedPermissions({ cwd: "/repo" }),
    ).resolves.toEqual([
      {
        id: "perm_1",
        projectID: "proj_1",
        action: "external_directory",
        resource: "/home/user/*",
        created: 1,
        updated: 2,
      },
    ]);

    await deleteOpenCodeSavedPermission({ cwd: "/repo", id: "perm 1" });
    const call = calls()[1]!;
    expect(call.method).toBe("DELETE");
    expect(call.url).toBe(
      "http://127.0.0.1:4096/api/permission/saved/perm%201?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    );
  });

  it("does not call the server for an empty permission id", async () => {
    await deleteOpenCodeSavedPermission({ cwd: "/repo", id: "  " });
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });
});
