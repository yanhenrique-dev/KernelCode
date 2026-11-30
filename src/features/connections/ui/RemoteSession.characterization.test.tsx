// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { RemoteSession } from "./RemoteSession";
import { useModelSource } from "../../sessions/ui/modelSource";
import { newSession, type Block, type Session } from "../../sessions/model/session";
import { clearRemoteSessionCache } from "../data/remoteSessionCache";
import {
  pendingRemoteCommand,
  rememberRemoteSession,
  remoteSessionFor,
  savePendingRemoteCommand,
} from "../model/connections";
import { rememberRemoteProject, remotePath } from "../model/remoteProjects";
import { HOST_PROTOCOL_VERSION } from "../model/protocol";
import type {
  CommandReceipt,
  HostCommand,
  HostDescriptor,
  HostModelCatalog,
  HostSession,
  RemoteMachine,
  RemoteProvider,
} from "../model/protocol";
import type { RemoteSessionOverrides } from "../model/remoteSessionProjection";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const machine: RemoteMachine = {
  id: "machine",
  name: "Home Mac",
  endpoint: "ssh://me@home",
  environmentId: "env",
};
const projectCwd = "/home/me/repo";
const remoteCwd = remotePath("env", projectCwd);
const shell = newSession("opencode", remoteCwd, "opencode:glm-5");
const descriptor: HostDescriptor = {
  protocolVersion: HOST_PROTOCOL_VERSION,
  environmentId: "env",
  name: "Home Mac",
  providers: ["opencode"],
  capabilities: [
    "attachments.upload",
    "sessions.plan",
    "sessions.draft",
  ],
};
const catalog: HostModelCatalog = {
  models: {
    opencode: [
      {
        id: "opencode:glm-5",
        harness: "opencode",
        name: "GLM 5",
        settings: [
          {
            id: "variant",
            label: "Variant",
            kind: "select",
            value: "low",
            options: [
              { value: "low", label: "low" },
              { value: "high", label: "high" },
            ],
          },
        ],
      },
      {
        id: "opencode:gpt-5.4",
        harness: "opencode",
        name: "GPT-5.4",
        settings: [
          {
            id: "variant",
            label: "Variant",
            kind: "select",
            value: "low",
            options: [
              { value: "low", label: "low" },
              { value: "high", label: "high" },
            ],
          },
        ],
      },
    ],
  },
  errors: {},
};

function hostSnapshot(
  id: string,
  options: {
    blocks?: Block[];
    busy?: boolean;
    model?: string;
    modelSettings?: Record<string, string>;
    harness?: RemoteProvider;
  } = {},
): HostSession {
  const base = newSession("opencode", projectCwd, "opencode:glm-5");
  return {
    projectId: "project",
    revision: 1,
    updatedAt: 1,
    status: options.busy ? "running" : "idle",
    ...(options.busy ? { runId: "run-1" } : {}),
    session: {
      ...base,
      id,
      cwd: projectCwd,
      title: "Remote session",
      harness: options.harness ?? "opencode",
      model: options.model ?? "opencode:glm-5",
      modelSettings: options.modelSettings ?? {},
      runtimeMode: "supervised",
      busy: options.busy ?? false,
      blocks: options.blocks ?? [],
    },
  };
}

type Request = { method: string; params: Record<string, unknown> };
type Server = {
  machines: RemoteMachine[];
  machineError: string | undefined;
  failDescribe: number;
  failDelete: string | undefined;
  snapshots: Map<string, HostSession>;
  dispatch: (command: HostCommand) => Promise<CommandReceipt | undefined>;
  deleted: string[];
  failWorktree: boolean;
  worktree: { path: string; branch: string | null; head: string; isMain: boolean; missing: boolean };
};

let root: Root;
let container: HTMLDivElement;
let server: Server;
let requests: Request[];
let current: RemoteSessionOverrides;
let onSnapshot: ReturnType<typeof vi.fn>;
let onOpenFile: ReturnType<typeof vi.fn>;
let onOpenDiff: ReturnType<typeof vi.fn>;
let onOpenPlan: ReturnType<typeof vi.fn>;

function Probe({ overrides }: { overrides: RemoteSessionOverrides }) {
  const source = useModelSource();
  return createElement(
    "div",
    null,
    createElement(
      "span",
      { "data-testid": "blocks" },
      overrides.session?.blocks
        .map((block) => `${block.id}:${block.text}`)
        .join("|"),
    ),
    createElement(
      "span",
      { "data-testid": "busy" },
      String(!!overrides.session?.busy),
    ),
    createElement(
      "span",
      { "data-testid": "source" },
      source.id ?? "local",
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  localStorage.clear();
  clearRemoteSessionCache();
  rememberRemoteProject("env", {
    id: "project",
    cwd: projectCwd,
    name: "repo",
  });
  requests = [];
  server = {
    machines: [machine],
    machineError: undefined,
    failDescribe: 0,
    failDelete: undefined,
    snapshots: new Map(),
    dispatch: async (command) => ({
      commandId: command.commandId,
      sessionId:
        command.type === "create" ? "created-session" : command.sessionId,
      revision: 2,
    }),
    deleted: [],
    failWorktree: false,
    worktree: {
      path: "/home/me/repo-worktrees/dev",
      branch: "kernelcode/dev",
      head: "abc",
      isMain: false,
      missing: false,
    },
  };
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockImplementation(async (command, input) => {
    if (command === "remote_machines") {
      if (server.machineError) throw new Error(server.machineError);
      return server.machines;
    }
    if (command === "git_branches")
      return { current: "main", detached: false, branches: [] };
    if (command !== "remote_request")
      throw new Error(`Unexpected invoke ${command}`);
    const { method, params } = input as {
      method: string;
      params: Record<string, unknown>;
    };
    requests.push({ method, params });
    if (method === "environment.describe") {
      if (server.failDescribe > 0) {
        server.failDescribe--;
        throw new Error("Machine is unreachable");
      }
      return descriptor;
    }
    if (method === "sessions.sync") {
      const sessionId = params.sessionId as string;
      const value = server.snapshots.get(sessionId);
      if (!value) throw new Error(`Unknown session ${sessionId}`);
      return { kind: "snapshot", value };
    }
    if (method === "models.list") return catalog;
    if (method === "commands.dispatch") {
      const result = await server.dispatch(params as HostCommand);
      if (!result) throw new Error("Host rejected request: no receipt");
      if (result.sessionId === "created-session")
        server.snapshots.set(
          "created-session",
          hostSnapshot("created-session"),
        );
      return result;
    }
    if (method === "sessions.delete") {
      if (server.failDelete) throw new Error(server.failDelete);
      server.deleted.push(params.sessionId as string);
      return;
    }
    if (method === "attachments.upload")
      return {
        offset:
          (params.offset as number) +
          Buffer.from(params.data as string, "base64").length,
      };
    if (method === "git.worktreeCreate") {
      if (server.failWorktree) throw new Error("Worktree creation failed");
      return server.worktree;
    }
    throw new Error(`Unexpected remote method ${method}`);
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  current = undefined as unknown as RemoteSessionOverrides;
  onSnapshot = vi.fn();
  onOpenFile = vi.fn();
  onOpenDiff = vi.fn();
  onOpenPlan = vi.fn();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function flush(ms = 0) {
  await act(async () => {
    if (ms) await vi.advanceTimersByTimeAsync(ms);
    await Promise.resolve();
  });
  for (let index = 0; index < 3; index++)
    await act(async () => {
      await Promise.resolve();
    });
}

async function renderRemote(options: {
  visible?: boolean;
  shell?: Session;
} = {}) {
  const tab = options.shell ?? shell;
  await act(async () =>
    root.render(
      createElement(RemoteSession, {
        shell: tab,
        visible: options.visible ?? true,
        onSnapshot,
        onOpenFile,
        onOpenDiff,
        onOpenPlan,
        render: (overrides: RemoteSessionOverrides) => {
          current = overrides;
          return createElement(Probe, { overrides });
        },
      }),
    ),
  );
  await flush();
}

const blocks = () =>
  container.querySelector('[data-testid="blocks"]')?.textContent ?? "";
const methodCalls = (method: string) =>
  requests.filter((request) => request.method === method);
const dispatched = () =>
  methodCalls("commands.dispatch").map(
    (request) => request.params as unknown as HostCommand,
  );
const retryButton = () =>
  [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Retry",
  );

it("shows the missing-project fallback without asking for machines", async () => {
  await renderRemote({
    shell: { ...shell, cwd: "~" },
  });
  expect(container.textContent).toContain(
    "This project’s machine details are missing.",
  );
  expect(container.querySelector("button")).toBeNull();
  expect(vi.mocked(invoke)).not.toHaveBeenCalledWith(
    "remote_machines",
    undefined,
  );
});

it("offers Settings when the project's machine is not connected", async () => {
  server.machines = [];
  await renderRemote();
  expect(container.textContent).toContain(
    "The machine for this project isn’t connected on this computer.",
  );
  const manage = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Manage machines",
  )!;
  const opened = vi.fn();
  window.addEventListener("kernelcode:open-connections", opened);
  await act(async () => manage.click());
  expect(opened).toHaveBeenCalledTimes(1);
  window.removeEventListener("kernelcode:open-connections", opened);
});

it("shows the machine-list error and still offers Settings", async () => {
  server.machines = [];
  server.machineError = "No route to host";
  await renderRemote();
  expect(container.textContent).toContain("Could not read the machine list.");
  expect(container.textContent).toContain("No route to host");
  expect(container.textContent).toContain("Manage machines");
});

it("polls idle visible sessions every three seconds", async () => {
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  expect(methodCalls("sessions.sync")).toHaveLength(1);
  await flush(2_999);
  expect(methodCalls("sessions.sync")).toHaveLength(1);
  await flush(1);
  expect(methodCalls("sessions.sync")).toHaveLength(2);
});

it("polls a running session every 750 ms", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", { busy: true }),
  );
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  expect(methodCalls("sessions.sync")).toHaveLength(1);
  await flush(749);
  expect(methodCalls("sessions.sync")).toHaveLength(1);
  await flush(1);
  expect(methodCalls("sessions.sync")).toHaveLength(2);
});

it("polls a hidden idle tab every ten seconds", async () => {
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote({ visible: false });
  expect(methodCalls("sessions.sync")).toHaveLength(1);
  await flush(9_999);
  expect(methodCalls("sessions.sync")).toHaveLength(1);
  await flush(1);
  expect(methodCalls("sessions.sync")).toHaveLength(2);
});

it("backs off after a connection failure and describes the host again", async () => {
  server.failDescribe = 1;
  await renderRemote();
  expect(methodCalls("environment.describe")).toHaveLength(1);
  await flush(1_499);
  expect(methodCalls("environment.describe")).toHaveLength(1);
  await flush(1);
  expect(methodCalls("environment.describe")).toHaveLength(2);
  expect(methodCalls("models.list").length).toBeGreaterThanOrEqual(1);
});

it("switches transcripts when the tab's stored session changes", async () => {
  server.snapshots.set(
    "one",
    hostSnapshot("one", {
      blocks: [{ id: "old", role: "user", text: "old" }],
    }),
  );
  server.snapshots.set(
    "two",
    hostSnapshot("two", {
      blocks: [{ id: "new", role: "user", text: "new" }],
    }),
  );
  rememberRemoteSession(shell.id, "one");
  await renderRemote();
  expect(blocks()).toBe("old:old");
  await act(async () => {
    rememberRemoteSession(shell.id, "two");
  });
  await flush();
  expect(blocks()).toBe("new:new");
  expect(onSnapshot).toHaveBeenCalledWith(
    shell.id,
    expect.objectContaining({ projectId: "project" }),
  );
});

it("creates a conversation then sends the first turn to it", async () => {
  await renderRemote();
  expect(current.session?.workspaceMode).toBe("current");
  expect(current.session?.worktreeBase).toBe("HEAD");
  let accepted: boolean | void = false;
  await act(async () => {
    accepted = current.onSubmit!(shell.id, "Hello host", []);
  });
  expect(accepted).toBe(true);
  expect(blocks()).toContain("Hello host");
  expect(container.querySelector('[data-testid="busy"]')?.textContent).toBe(
    "true",
  );
  await flush();
  const commands = dispatched();
  expect(commands[0]).toMatchObject({
    type: "create",
    projectId: "project",
    harness: "opencode",
    model: "opencode:glm-5",
  });
  expect(commands[1]).toMatchObject({
    type: "send",
    sessionId: "created-session",
    text: "Hello host",
    intent: "default",
    attachments: [],
  });
  expect(remoteSessionFor(shell.id)).toBe("created-session");
  expect(
    pendingRemoteCommand(
      remotePath("env", projectCwd),
      "env",
      "created-session",
      shell.id,
    ),
  ).toBeUndefined();
});

it("creates a temporary worktree for a first turn and reports its branch", async () => {
  await renderRemote();
  await act(async () => {
    current.onWorkspaceModeChange!(shell.id, "worktree", "main");
  });
  await act(async () => {
    current.onSubmit!(shell.id, "Worktree turn", []);
  });
  await flush();
  expect(methodCalls("git.worktreeCreate")[0]?.params).toMatchObject({
    projectId: "project",
    cwd: projectCwd,
    base: "main",
    existing: false,
  });
  expect(dispatched()[0]).toMatchObject({
    type: "create",
    worktreeCwd: server.worktree.path,
    autoWorktreeBranch: server.worktree.branch,
  });
});

it("saves a draft on the host and shows it before the next sync", async () => {
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  rememberRemoteSession(shell.id, "host-session");
  server.dispatch = async (command) => {
    if (command.type === "draft")
      server.snapshots.set(
        "host-session",
        hostSnapshot("host-session", {
          blocks: [
            {
              id: command.commandId,
              role: "user",
              text: command.text,
              draft: true,
            },
          ],
        }),
      );
    return {
      commandId: command.commandId,
      sessionId: "host-session",
      revision: 2,
    };
  };
  await renderRemote();
  await act(async () => {
    current.onSaveDraft!(shell.id, "saved draft", []);
  });
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "draft",
    sessionId: "host-session",
    text: "saved draft",
  });
  expect(blocks()).toContain("saved draft");
});

it("waits for a running turn before configuring the host session", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", { busy: true }),
  );
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  await act(async () => {
    current.onModelChange!(shell.id, "opencode", "opencode:gpt-5.4");
  });
  await flush();
  expect(dispatched().some((command) => command.type === "configure")).toBe(
    false,
  );
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  await flush(750);
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "configure",
    sessionId: "host-session",
    model: "opencode:gpt-5.4",
  });
});

it("keeps an unconfirmed command visible and offers a durable retry", async () => {
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  rememberRemoteSession(shell.id, "host-session");
  savePendingRemoteCommand(
    remotePath("env", projectCwd),
    "env",
    {
      type: "send",
      commandId: "pending-1",
      sessionId: "host-session",
      text: "queued",
    },
    shell.id,
  );
  await renderRemote();
  expect(container.textContent).toContain(
    "Waiting for the host to confirm your request.",
  );
  expect(blocks()).toBe("pending-1:queued");
  await act(async () => retryButton()!.click());
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "send",
    commandId: "pending-1",
    text: "queued",
  });
  expect(container.textContent).not.toContain(
    "Waiting for the host to confirm your request.",
  );
});

it("applies a model change once the host session is idle", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", { modelSettings: { variant: "low" } }),
  );
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  await act(async () => {
    current.onModelChange!(shell.id, "opencode", "opencode:gpt-5.4");
  });
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "configure",
    sessionId: "host-session",
    model: "opencode:gpt-5.4",
    modelSettings: { variant: "low" },
    runtimeMode: "supervised",
  });
  expect(dispatched().at(-1)).not.toHaveProperty("harness");
});

it("hides a removed draft until the host echoes the removal", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", {
      blocks: [
        { id: "draft-1", role: "user", text: "draft text", draft: true },
        { id: "user-1", role: "user", text: "hello" },
      ],
    }),
  );
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  expect(blocks()).toContain("draft-1:draft text");
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", {
      blocks: [{ id: "user-1", role: "user", text: "hello" }],
    }),
  );
  let removed: boolean | void = false;
  await act(async () => {
    removed = current.onRemoveDraft!(shell.id, "draft-1");
  });
  expect(removed).toBe(true);
  expect(blocks()).toBe("user-1:hello");
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "removeDraft",
    sessionId: "host-session",
    draftBlockId: "draft-1",
  });
});

it("discards a draft-only conversation and clears the tab binding", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", {
      blocks: [{ id: "draft-1", role: "user", text: "only", draft: true }],
    }),
  );
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  await act(async () => {
    current.onRemoveDraft!(shell.id, "draft-1");
  });
  await flush();
  expect(server.deleted).toEqual(["host-session"]);
  expect(remoteSessionFor(shell.id)).toBeUndefined();
  expect(onSnapshot).toHaveBeenCalledWith(shell.id, undefined);
});

it("keeps the draft visible when the host refuses to discard it", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", {
      blocks: [{ id: "draft-1", role: "user", text: "only", draft: true }],
    }),
  );
  server.failDelete = "Delete failed";
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  await act(async () => {
    current.onRemoveDraft!(shell.id, "draft-1");
  });
  await flush();
  expect(server.deleted).toEqual([]);
  expect(remoteSessionFor(shell.id)).toBe("host-session");
  expect(container.textContent).toContain("Delete failed");
  expect(blocks()).toContain("draft-1:only");
});

it("offers a retry for a failed turn without changing its command id", async () => {
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  rememberRemoteSession(shell.id, "host-session");
  let fail = true;
  server.dispatch = async (command) => {
    if (fail) {
      fail = false;
      throw new Error("Host rejected request: nope");
    }
    return {
      commandId: command.commandId,
      sessionId: "host-session",
      revision: 2,
    };
  };
  await renderRemote();
  await act(async () => {
    current.onSubmit!(shell.id, "send me", []);
  });
  await flush();
  expect(container.textContent).toContain(
    "Couldn’t send the message on Home Mac.",
  );
  const first = dispatched()[0];
  const retry = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Try again",
  )!;
  await act(async () => retry.click());
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "send",
    commandId: first.commandId,
    text: "send me",
  });
});

it("forwards cancel, approval, answer and compact to the host", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", { busy: true }),
  );
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  await act(async () => current.onStop!(shell.id));
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "cancel",
    sessionId: "host-session",
    runId: "run-1",
  });
  await act(async () => current.onApproval!(shell.id, 7, "allow"));
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "approve",
    sessionId: "host-session",
    runId: "run-1",
    requestId: 7,
    decision: "allow",
  });
  await act(async () =>
    current.onQuestionReply!(shell.id, 8, { kind: "skipped" }),
  );
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "answer",
    sessionId: "host-session",
    runId: "run-1",
    requestId: 8,
    reply: { kind: "skipped" },
  });
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  await flush(750);
  let compacted: boolean | void = false;
  await act(async () => {
    compacted = current.onCompactContext!(shell.id);
  });
  expect(compacted).toBe(true);
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "compact",
    sessionId: "host-session",
  });
});

it("projects the host conversation and routes pane actions to it", async () => {
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  expect(current.remoteSession).toBe(true);
  expect(current.remoteFeatures).toEqual({
    attachments: true,
    plan: true,
    draft: true,
  });
  expect(current.allowedModelHarnesses).toEqual(["opencode"]);
  expect(current.remoteSessionStarted).toBe(true);
  expect(current.reviewUndoLocked).toBe(true);
  expect(current.session).toMatchObject({
    id: shell.id,
    cwd: remoteCwd,
    harness: "opencode",
    model: "opencode:glm-5",
    runtimeMode: "supervised",
  });
  expect(current.session?.worktreeCwd).toBeUndefined();
  expect(container.querySelector('[data-testid="source"]')?.textContent).toBe(
    "remote:env",
  );
  current.onOpenFile!("src/app.ts");
  expect(onOpenFile).toHaveBeenCalledWith(
    "remote://env/home/me/repo/src/app.ts",
  );
  current.onOpenPlan!(shell.id, "plan-1");
  expect(onOpenPlan).toHaveBeenCalledWith(shell.id, "plan-1");
  expect(() => current.onCwdChange!(shell.id, "/tmp")).not.toThrow();
});

it("uploads an attachment before sending its host reference", async () => {
  server.snapshots.set("host-session", hostSnapshot("host-session"));
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  const file = {
    id: "file-1",
    name: "note.txt",
    mimeType: "text/plain",
    kind: "file" as const,
    size: 2,
    data: "aGk=",
  };
  await act(async () => {
    current.onSubmit!(shell.id, "with file", [file]);
  });
  await flush();
  expect(methodCalls("attachments.upload")[0]?.params).toMatchObject({
    id: "file-1",
    offset: 0,
    size: 2,
    data: "aGk=",
  });
  expect(dispatched().at(-1)).toMatchObject({
    type: "send",
    sessionId: "host-session",
    text: "with file",
    attachments: [
      {
        id: "file-1",
        name: "note.txt",
        mimeType: "text/plain",
        kind: "file",
        size: 2,
      },
    ],
  });
});

it("creates a conversation then saves the first turn as a draft", async () => {
  await renderRemote();
  await act(async () => {
    current.onSaveDraft!(shell.id, "draft first", []);
  });
  await flush();
  const commands = dispatched();
  expect(commands[0]).toMatchObject({ type: "create", projectId: "project" });
  expect(commands[1]).toMatchObject({
    type: "draft",
    sessionId: "created-session",
    text: "draft first",
  });
  expect(remoteSessionFor(shell.id)).toBe("created-session");
});

it("retries a queued create and then dispatches its stored follow-up", async () => {
  savePendingRemoteCommand(
    remotePath("env", projectCwd),
    "env",
    {
      type: "create",
      commandId: "pending-create",
      projectId: "project",
      harness: "opencode",
      model: "opencode:glm-5",
      runtimeMode: "supervised",
    },
    shell.id,
    {
      type: "send",
      commandId: "pending-send",
      sessionId: "",
      text: "queued first",
      attachments: [],
    },
  );
  await renderRemote();
  await act(async () => retryButton()!.click());
  await flush();
  expect(dispatched()).toMatchObject([
    { type: "create", commandId: "pending-create" },
    {
      type: "send",
      commandId: "pending-send",
      sessionId: "created-session",
      text: "queued first",
    },
  ]);
});

it("retries a rejected first turn by creating the conversation again", async () => {
  let fail = true;
  server.dispatch = async (command) => {
    if (fail && command.type === "create") {
      fail = false;
      throw new Error("Host rejected request: first turn rejected");
    }
    return {
      commandId: command.commandId,
      sessionId:
        command.type === "create" ? "created-session" : command.sessionId,
      revision: 2,
    };
  };
  await renderRemote();
  await act(async () => {
    current.onSubmit!(shell.id, "first try", []);
  });
  await flush();
  expect(container.textContent).toContain(
    "Couldn’t send the message on Home Mac.",
  );
  const retry = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Try again",
  )!;
  await act(async () => retry.click());
  await flush();
  const commands = dispatched();
  expect(commands.filter((command) => command.type === "send")).toHaveLength(1);
  expect(commands.at(-2)).toMatchObject({
    type: "create",
    projectId: "project",
  });
  expect(commands.at(-1)).toMatchObject({
    type: "send",
    sessionId: "created-session",
    text: "first try",
  });
  expect(remoteSessionFor(shell.id)).toBe("created-session");
});

it("keeps the first turn retryable when worktree creation fails", async () => {
  server.failWorktree = true;
  await renderRemote();
  await act(async () => {
    current.onWorkspaceModeChange!(shell.id, "worktree", "main");
  });
  await act(async () => {
    current.onSubmit!(shell.id, "worktree retry", []);
  });
  await flush();
  expect(container.textContent).toContain("Worktree creation failed");
  expect(dispatched()).toHaveLength(0);
  server.failWorktree = false;
  const retry = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Try again",
  )!;
  await act(async () => retry.click());
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "send",
    text: "worktree retry",
  });
});

it("submits an approved plan with build intent and its plan block", async () => {
  server.snapshots.set(
    "host-session",
    hostSnapshot("host-session", {
      blocks: [{ id: "plan-1", role: "plan", text: "1. Do it" }],
    }),
  );
  rememberRemoteSession(shell.id, "host-session");
  await renderRemote();
  await act(async () => {
    current.onBuildPlan!(shell.id, "plan-1");
  });
  await flush();
  expect(dispatched().at(-1)).toMatchObject({
    type: "send",
    sessionId: "host-session",
    text: "Build the approved plan:\n\n1. Do it",
    intent: "build",
    planBlockId: "plan-1",
  });
});
