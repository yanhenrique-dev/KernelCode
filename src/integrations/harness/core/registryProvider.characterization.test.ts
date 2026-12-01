import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../../platform/tauri/invoke", () => ({
  invoke: vi.fn(),
  isTauri: () => false,
}));

import {
  archiveHarnessProviderSession,
  bindHarnessSession,
  canDeleteHarnessProviderSession,
  checkHarnessPluginUpdates,
  deleteHarnessProviderSession,
  discardHarnessSession,
  forgetHarnessSession,
  generateHarnessBranchName,
  generateHarnessCommitMessage,
  generateHarnessPrContent,
  generateHarnessTitle,
  listHarnessConfig,
  listHarnessPlugins,
  listHarnessSavedPermissions,
  reconcileHarnessSessions,
  registerHarness,
  removeHarnessSavedPermission,
  renameHarnessProviderSession,
  resetHarnessIdlePark,
  resetHarnessRegistryForTests,
  stopHarnessSession,
  updateHarnessPlugins,
  type HarnessAdapter,
} from "./registry";

afterEach(() => {
  resetHarnessRegistryForTests();
  resetHarnessIdlePark();
});

function adapter(overrides: Partial<HarnessAdapter> = {}): HarnessAdapter {
  return {
    id: "opencode",
    live: true,
    sendTurn: vi.fn(async () => undefined),
    steerTurn: vi.fn(async () => undefined),
    cancelTurn: vi.fn(async () => undefined),
    respondApproval: vi.fn(),
    stopSession: vi.fn(async () => undefined),
    forgetSession: vi.fn(async () => undefined),
    bindSession: vi.fn(),
    ...overrides,
  };
}

const state = {
  sessionId: "s1",
  cwd: "/repo",
  model: "opencode:model",
  runtimeMode: "full-access" as const,
};

const plugin = {
  id: "p1",
  source: { type: "npm", target: "pkg" },
};

it("resolves every optional provider capability to its empty fallback", async () => {
  registerHarness(adapter());

  await expect(listHarnessSavedPermissions("opencode", { cwd: "/repo" })).resolves.toEqual([]);
  await expect(
    removeHarnessSavedPermission("opencode", { cwd: "/repo", id: "p1" }),
  ).resolves.toBeUndefined();
  await expect(listHarnessConfig("opencode", { cwd: "/repo" })).resolves.toEqual([]);
  await expect(listHarnessPlugins("opencode", { cwd: "/repo" })).resolves.toEqual([]);
  await expect(
    checkHarnessPluginUpdates("opencode", { cwd: "/repo", target: "pkg" }),
  ).resolves.toEqual([]);
  await expect(
    updateHarnessPlugins("opencode", { cwd: "/repo", targets: ["pkg"] }),
  ).resolves.toBeUndefined();

  expect(canDeleteHarnessProviderSession("opencode")).toBe(false);
  await expect(
    deleteHarnessProviderSession("opencode", {
      sessionId: "s1",
      providerSessionId: "p1",
      cwd: "/repo",
    }),
  ).resolves.toBe(false);
  await expect(
    renameHarnessProviderSession("opencode", {
      sessionId: "s1",
      providerSessionId: "p1",
      cwd: "/repo",
      title: "Title",
    }),
  ).resolves.toBe(false);
  await expect(
    archiveHarnessProviderSession("opencode", {
      sessionId: "s1",
      providerSessionId: "p1",
      cwd: "/repo",
      archived: true,
    }),
  ).resolves.toBe(false);

  await expect(generateHarnessTitle("opencode", { ...state, message: "hi" })).resolves.toBeNull();
  await expect(generateHarnessPrContent("opencode", "/repo")).resolves.toBeNull();
  await expect(generateHarnessBranchName("opencode", "/repo", "hi")).resolves.toBeNull();
  await expect(generateHarnessCommitMessage("opencode", "/repo")).rejects.toThrow(
    "opencode does not support commit message generation",
  );
});

it("forwards each provider capability in the order the caller passed it", async () => {
  const listSavedPermissions = vi.fn(async () => [{ id: "p1", action: "allow", resource: "bash" }]);
  const removeSavedPermission = vi.fn(async () => undefined);
  const listConfig = vi.fn(async () => [{ type: "directory" as const, path: "/repo" }]);
  const listPlugins = vi.fn(async () => [plugin]);
  const checkPluginUpdates = vi.fn(async () => [plugin]);
  const updatePlugins = vi.fn(async () => undefined);
  const deleteProviderSession = vi.fn(async () => true);
  const renameProviderSession = vi.fn(async () => true);
  const archiveProviderSession = vi.fn(async () => true);
  registerHarness(
    adapter({
      listSavedPermissions,
      removeSavedPermission,
      listConfig,
      listPlugins,
      checkPluginUpdates,
      updatePlugins,
      deleteProviderSession,
      renameProviderSession,
      archiveProviderSession,
    }),
  );

  await listHarnessSavedPermissions("opencode", { cwd: "/repo" });
  await removeHarnessSavedPermission("opencode", { cwd: "/repo", id: "p1" });
  await listHarnessConfig("opencode", { cwd: "/repo" });
  await listHarnessPlugins("opencode", { cwd: "/repo" });
  await checkHarnessPluginUpdates("opencode", { cwd: "/repo", target: "pkg" });
  await updateHarnessPlugins("opencode", { cwd: "/repo", targets: ["pkg"] });
  expect(canDeleteHarnessProviderSession("opencode")).toBe(true);
  const deleteInput = {
    sessionId: "s1",
    providerSessionId: "p1",
    cwd: "/repo",
  };
  await deleteHarnessProviderSession("opencode", deleteInput);
  const renameInput = { ...deleteInput, title: "Title" };
  await renameHarnessProviderSession("opencode", renameInput);
  const archiveInput = { ...deleteInput, archived: true };
  await archiveHarnessProviderSession("opencode", archiveInput);

  expect(listSavedPermissions).toHaveBeenCalledWith({ cwd: "/repo" });
  expect(removeSavedPermission).toHaveBeenCalledWith({ cwd: "/repo", id: "p1" });
  expect(listConfig).toHaveBeenCalledWith({ cwd: "/repo" });
  expect(listPlugins).toHaveBeenCalledWith({ cwd: "/repo" });
  expect(checkPluginUpdates).toHaveBeenCalledWith({ cwd: "/repo", target: "pkg" });
  expect(updatePlugins).toHaveBeenCalledWith({ cwd: "/repo", targets: ["pkg"] });
  expect(deleteProviderSession).toHaveBeenCalledWith(deleteInput);
  expect(renameProviderSession).toHaveBeenCalledWith(renameInput);
  expect(archiveProviderSession).toHaveBeenCalledWith(archiveInput);
});

it("binds a restored session and reseeds its task lists only from task blocks", () => {
  const bindSession = vi.fn();
  const restoreTaskLists = vi.fn();
  registerHarness(adapter({ bindSession, restoreTaskLists }));
  const list = { items: [{ text: "Inspect", status: "pending" as const }] };

  bindHarnessSession("opencode", "thread-1", "provider-1", "/repo", "acct", [
    { id: "1", role: "tasks", text: "", taskList: list },
    { id: "2", role: "assistant", text: "", taskList: { items: [] } },
  ]);

  expect(bindSession).toHaveBeenCalledWith("thread-1", "provider-1", "/repo", "acct");
  expect(restoreTaskLists).toHaveBeenCalledWith("thread-1", [list]);
});

it("skips task reseeding without blocks or a matching adapter method", () => {
  const bindSession = vi.fn();
  const restoreTaskLists = vi.fn();
  registerHarness(adapter({ bindSession, restoreTaskLists }));
  bindHarnessSession("opencode", "thread-1", "provider-1", "/repo");
  bindHarnessSession("opencode", "thread-1", "provider-1", "/repo", undefined, [
    { id: "1", role: "assistant", text: "" },
  ]);
  expect(restoreTaskLists).not.toHaveBeenCalled();

  resetHarnessRegistryForTests();
  const plainBind = vi.fn();
  registerHarness(adapter({ bindSession: plainBind }));
  bindHarnessSession("opencode", "thread-1", "provider-1", "/repo", undefined, [
    { id: "1", role: "tasks", text: "", taskList: { items: [] } },
  ]);
  expect(plainBind).toHaveBeenCalledTimes(1);
});

it("maps provider reconciliation results by session id", async () => {
  const reconcileSession = vi.fn(async (input: { sessionId: string }) =>
    input.sessionId === "s2"
      ? { state: "missing" as const, active: false }
      : { state: "alive" as const, active: true },
  );
  registerHarness(adapter({ reconcileSession }));

  const results = await reconcileHarnessSessions([
    { harness: "opencode", sessionId: "s1", providerSessionId: "p1", cwd: "/repo" },
    { harness: "opencode", sessionId: "s2", providerSessionId: "p2", cwd: "/repo" },
    { harness: "opencode", sessionId: "s3", cwd: "/repo" },
    { harness: "opencode", sessionId: "s4", providerSessionId: "  ", cwd: "/repo" },
  ]);

  expect([...results]).toEqual([
    ["s1", { state: "alive", active: true }],
    ["s2", { state: "missing", active: false }],
  ]);
  expect(reconcileSession).toHaveBeenCalledTimes(2);
});

it("treats a failed reconciliation as offline without clearing a binding", async () => {
  registerHarness(
    adapter({
      reconcileSession: vi.fn(async (input: { sessionId: string }) => {
        if (input.sessionId === "s1") throw new Error("provider down");
        return { state: "alive" as const, active: true };
      }),
    }),
  );

  const results = await reconcileHarnessSessions([
    { harness: "opencode", sessionId: "s1", providerSessionId: "p1", cwd: "/repo" },
    { harness: "opencode", sessionId: "s2", providerSessionId: "p2", cwd: "/repo" },
  ]);

  expect(results.get("s1")).toEqual({ state: "offline", active: false });
  expect(results.get("s2")).toEqual({ state: "alive", active: true });
});

it("skips reconciliation entirely without an adapter method", async () => {
  registerHarness(adapter());
  const results = await reconcileHarnessSessions([
    { harness: "opencode", sessionId: "s1", providerSessionId: "p1", cwd: "/repo" },
  ]);
  expect(results.size).toBe(0);
});

it("forwards the generation helpers and their optional signals", async () => {
  const title = { title: "Title", workItem: null };
  const pr = { title: "PR", body: "Body", base: "main", head: "feature" };
  const generateTitle = vi.fn(async () => title);
  const generateCommitMessage = vi.fn(async () => "commit message");
  const generatePrContent = vi.fn(async () => pr);
  const generateBranchName = vi.fn(async () => "feature");
  registerHarness(
    adapter({
      generateTitle,
      generateCommitMessage,
      generatePrContent,
      generateBranchName,
    }),
  );

  const controller = new AbortController();
  await expect(
    generateHarnessTitle("opencode", { ...state, message: "hi" }),
  ).resolves.toEqual(title);
  await expect(
    generateHarnessCommitMessage("opencode", "/repo"),
  ).resolves.toBe("commit message");
  await expect(
    generateHarnessCommitMessage("opencode", "/repo", controller.signal, ["a.ts"]),
  ).resolves.toBe("commit message");
  await expect(generateHarnessPrContent("opencode", "/repo")).resolves.toEqual(pr);
  await expect(
    generateHarnessBranchName("opencode", "/repo", "hi"),
  ).resolves.toBe("feature");

  expect(generateCommitMessage.mock.calls[0]).toEqual(["/repo", undefined]);
  expect(generateCommitMessage.mock.calls[1]).toEqual([
    "/repo",
    controller.signal,
    ["a.ts"],
  ]);

  controller.abort();
  await expect(
    generateHarnessCommitMessage("opencode", "/repo", controller.signal),
  ).rejects.toThrow();
  expect(generateCommitMessage).toHaveBeenCalledTimes(2);
});


it("stops only live sessions but forgets a registered adapter even when offline", async () => {
  const stopSession = vi.fn(async () => undefined);
  const forgetSession = vi.fn(async () => undefined);
  const discardSession = vi.fn(async () => undefined);
  registerHarness(adapter({ stopSession, forgetSession, discardSession }));

  await stopHarnessSession("opencode", "s1");
  await forgetHarnessSession("opencode", "s1");
  await discardHarnessSession("opencode", "s1");
  expect(stopSession).toHaveBeenCalledWith("s1");
  expect(forgetSession).toHaveBeenCalledWith("s1");
  expect(discardSession).toHaveBeenCalledWith("s1");

  const offlineStop = vi.fn(async () => undefined);
  const offlineForget = vi.fn(async () => undefined);
  resetHarnessRegistryForTests();
  registerHarness(
    adapter({ live: false, stopSession: offlineStop, forgetSession: offlineForget }),
  );
  await stopHarnessSession("opencode", "s1");
  await forgetHarnessSession("opencode", "s1");
  expect(offlineStop).not.toHaveBeenCalled();
  expect(offlineForget).toHaveBeenCalledWith("s1");

  resetHarnessRegistryForTests();
  await expect(stopHarnessSession("opencode", "s1")).resolves.toBeUndefined();
  await expect(forgetHarnessSession("opencode", "s1")).resolves.toBeUndefined();
  await expect(discardHarnessSession("opencode", "s1")).resolves.toBeUndefined();
});

