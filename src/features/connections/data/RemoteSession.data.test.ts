import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { newSession } from "../../sessions/model/session";
import type {
  HostDescriptor,
  HostModelCatalog,
  HostSession,
} from "../model/protocol";
import {
  cachedDescriptor,
  cachedModelCatalog,
  cachedSessionSnapshot,
  clearRemoteSessionCache,
  forgetSessionSnapshot,
  preloadRemoteSession,
  rememberDescriptor,
  rememberModelCatalog,
  rememberSessionSnapshot,
} from "./remoteSessionCache";
import {
  createRemoteWorktree,
  deleteRemoteSession,
  describeRemoteHost,
  dispatchRemoteCommand,
  listRemoteModels,
  loadRemoteSnapshot,
} from "./remoteSessionClient";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const session = (id: string): HostSession => ({
  projectId: "project",
  revision: 1,
  status: "idle",
  updatedAt: 1,
  session: {
    ...newSession("opencode", "/home/me/repo"),
    id,
    cwd: "/home/me/repo",
  },
});
const descriptor: HostDescriptor = {
  protocolVersion: 1,
  environmentId: "env",
  name: "Home Mac",
  providers: ["opencode"],
  capabilities: [],
};
const catalog: HostModelCatalog = { models: { opencode: [] }, errors: {} };

beforeEach(() => {
  vi.mocked(invoke).mockReset();
  clearRemoteSessionCache();
});
afterEach(() => clearRemoteSessionCache());

it("sends every host operation with its exact bridge payload", async () => {
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "remote_request") return { environmentId: "env" };
    throw new Error(`Unexpected ${command}`);
  });
  await describeRemoteHost("machine");
  await listRemoteModels("machine", "project");
  await dispatchRemoteCommand("machine", {
    type: "compact",
    commandId: "command",
    sessionId: "session",
  });
  await deleteRemoteSession("machine", "project", "session");
  await createRemoteWorktree("machine", {
    projectId: "project",
    cwd: "/home/me/repo",
    branch: "kernelcode/dev",
    base: "main",
    existing: false,
  });
  expect(vi.mocked(invoke).mock.calls).toEqual([
    [
      "remote_request",
      {
        machineId: "machine",
        method: "environment.describe",
        params: { supportedProviders: ["opencode"] },
      },
    ],
    [
      "remote_request",
      {
        machineId: "machine",
        method: "models.list",
        params: { projectId: "project" },
      },
    ],
    [
      "remote_request",
      {
        machineId: "machine",
        method: "commands.dispatch",
        params: {
          type: "compact",
          commandId: "command",
          sessionId: "session",
        },
      },
    ],
    [
      "remote_request",
      {
        machineId: "machine",
        method: "sessions.delete",
        params: { projectId: "project", sessionId: "session" },
      },
    ],
    [
      "remote_request",
      {
        machineId: "machine",
        method: "git.worktreeCreate",
        params: {
          projectId: "project",
          cwd: "/home/me/repo",
          branch: "kernelcode/dev",
          base: "main",
          existing: false,
        },
      },
    ],
  ]);
});

it("loads a snapshot through the client's sync bridge", async () => {
  vi.mocked(invoke).mockImplementation(async (_command, input) => {
    const { method } = input as { method: string };
    if (method === "sessions.sync")
      return { kind: "snapshot", value: session("host-session") };
    throw new Error(`Unexpected ${method}`);
  });
  await expect(
    loadRemoteSnapshot("machine", "host-session"),
  ).resolves.toMatchObject({ session: { id: "host-session" } });
});

it("keeps recent transcripts and forgets only the discarded one", () => {
  for (let index = 0; index < 9; index++)
    rememberSessionSnapshot("machine", `session-${index}`, session(`session-${index}`));
  expect(cachedSessionSnapshot("machine", "session-0")).toBeUndefined();
  expect(cachedSessionSnapshot("machine", "session-8")?.session.id).toBe(
    "session-8",
  );
  forgetSessionSnapshot("machine", "session-8");
  expect(cachedSessionSnapshot("machine", "session-8")).toBeUndefined();
});

it("caches descriptors and catalogs until the test seam clears them", () => {
  rememberDescriptor("machine", descriptor);
  rememberModelCatalog("machine", "project", catalog);
  expect(cachedDescriptor("machine")).toBe(descriptor);
  expect(cachedModelCatalog("machine", "project")).toBe(catalog);
  clearRemoteSessionCache();
  expect(cachedDescriptor("machine")).toBeUndefined();
  expect(cachedModelCatalog("machine", "project")).toBeUndefined();
});

it("preloads each transcript once", async () => {
  const sync = vi.fn(async () => ({
    kind: "snapshot",
    value: session("host-session"),
  }));
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command !== "remote_request") throw new Error(`Unexpected ${command}`);
    return sync();
  });
  await preloadRemoteSession("machine", "host-session");
  await preloadRemoteSession("machine", "host-session");
  expect(sync).toHaveBeenCalledTimes(1);
  expect(cachedSessionSnapshot("machine", "host-session")?.session.id).toBe(
    "host-session",
  );
});
