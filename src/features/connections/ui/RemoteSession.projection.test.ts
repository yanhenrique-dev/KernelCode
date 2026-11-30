// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { newSession, type Block } from "../../sessions/model/session";
import {
  projectRemoteSession,
  remoteDraftSnapshot,
  remoteSessionActivity,
  remoteSessionLeavingDrafts,
  remoteSessionUnconfirmed,
  type RemoteConfiguration,
  type RemoteOptimisticTurn,
  type RemoteStartingTurn,
  type RemoteUnseenSend,
} from "../model/remoteSessionProjection";

const shell = newSession("opencode", "remote://env/home/me/repo");
const configuration: RemoteConfiguration = {
  harness: "opencode",
  model: "opencode:glm-5",
  settings: { variant: "low" },
  mode: "supervised",
};
const turnModel = {
  harness: "opencode" as const,
  id: "opencode:glm-5",
  name: "GLM 5",
};
const turn = (
  overrides: Partial<RemoteOptimisticTurn> = {},
): RemoteOptimisticTurn => ({
  commandId: "command-1",
  text: "hello",
  attachments: [],
  intent: "default",
  startedAt: 1,
  turnModel,
  ...overrides,
});
const host = {
  ...shell,
  id: "host-session",
  cwd: "/home/me/repo",
  blocks: [
    { id: "draft-1", role: "user" as const, text: "draft", draft: true },
    { id: "user-1", role: "user" as const, text: "hello" },
  ],
};

it("treats a sent draft as busy only when it is not a draft", () => {
  const draft: RemoteStartingTurn = { ...turn({ draft: true }), failed: false };
  expect(
    remoteSessionActivity({
      hostSession: host,
      pending: undefined,
      unseenSend: undefined,
      starting: draft,
      activeSessionId: "host-session",
    }).busy,
  ).toBe(false);
  const message: RemoteStartingTurn = { ...turn(), failed: false };
  expect(
    remoteSessionActivity({
      hostSession: host,
      pending: undefined,
      unseenSend: undefined,
      starting: message,
      activeSessionId: "host-session",
    }).busy,
  ).toBe(true);
});

it("marks an accepted command busy until the host echoes its block", () => {
  const unseen: RemoteUnseenSend = {
    ...turn(),
    sessionId: "host-session",
  };
  expect(
    remoteSessionActivity({
      hostSession: host,
      pending: undefined,
      unseenSend: unseen,
      starting: undefined,
      activeSessionId: "host-session",
    }),
  ).toMatchObject({ unseenActive: true, busy: true });
  expect(
    remoteSessionActivity({
      hostSession: { ...host, blocks: [...host.blocks, { id: "command-1", role: "user", text: "hello" }] },
      pending: undefined,
      unseenSend: unseen,
      starting: undefined,
      activeSessionId: "host-session",
    }),
  ).toMatchObject({ unseenActive: false, busy: false });
});

it("hides leaving drafts but keeps a pending send's unconfirmed block", () => {
  const pending = {
    type: "send" as const,
    commandId: "pending-1",
    sessionId: "host-session",
    text: "queued",
    draftBlockId: "draft-1",
  };
  const activity = remoteSessionActivity({
    hostSession: host,
    pending,
    unseenSend: undefined,
    starting: undefined,
    activeSessionId: "host-session",
  });
  const leaving = remoteSessionLeavingDrafts({
    removingDraft: undefined,
    activity,
    pending,
    unseenSend: undefined,
    starting: undefined,
  });
  expect([...leaving]).toEqual(["draft-1"]);
  const unconfirmed = remoteSessionUnconfirmed({
    activity,
    pending,
    starting: undefined,
    unseenSend: undefined,
  });
  expect(unconfirmed).toMatchObject({
    id: "pending-1",
    role: "user",
    text: "queued",
  });
});

it("projects the host transcript under the local tab ID and remote paths", () => {
  const { session, blocks, unconfirmed } = projectRemoteSession({
    shell,
    hostSession: host,
    environmentId: "env",
    projectCwd: "/home/me/repo",
    executionCwd: "/home/me/repo",
    branch: "main",
    configuration,
    draftWorkspaceMode: "current",
    draftWorktreeBase: "HEAD",
    busy: false,
    activity: {
      activeSessionId: "host-session",
      unseenActive: false,
      startingActive: false,
      pendingSendActive: false,
      busy: false,
    },
  });
  expect(session).toMatchObject({
    id: shell.id,
    cwd: "remote://env/home/me/repo",
    harness: "opencode",
    model: "opencode:glm-5",
    modelSettings: { variant: "low" },
    branch: "main",
    busy: false,
  });
  expect(session.worktreeCwd).toBeUndefined();
  expect(blocks?.map((block: Block) => block.id)).toEqual([
    "draft-1",
    "user-1",
  ]);
  expect(unconfirmed).toBeUndefined();
});

it("projects a new conversation with its worktree draft settings", () => {
  const { session } = projectRemoteSession({
    shell,
    hostSession: undefined,
    environmentId: "env",
    projectCwd: "/home/me/repo",
    executionCwd: "/home/me/repo-worktrees/dev",
    branch: "kernelcode/dev",
    configuration,
    draftWorkspaceMode: "worktree",
    draftWorktreeBase: "main",
    busy: false,
    activity: {
      activeSessionId: undefined,
      unseenActive: false,
      startingActive: false,
      pendingSendActive: false,
      busy: false,
    },
  });
  expect(session).toMatchObject({
    id: shell.id,
    title: shell.title,
    workspaceMode: "worktree",
    worktreeBase: "main",
    worktreeCwd: "remote://env/home/me/repo-worktrees/dev",
    blocks: [],
  });
});

it("builds the accepted-draft snapshot without dropping earlier blocks", () => {
  const command = {
    type: "draft" as const,
    commandId: "draft-2",
    sessionId: "host-session",
    text: "next",
  };
  const snapshot = remoteDraftSnapshot({
    current: { projectId: "project", revision: 4, updatedAt: 9, status: "idle", session: host },
    shell,
    sessionId: "host-session",
    projectId: "project",
    cwd: "/home/me/repo",
    configuration,
    command,
    attachments: [],
  });
  expect(snapshot.revision).toBe(4);
  expect(snapshot.session.blocks.map((block) => [block.id, block.draft])).toEqual([
    ["user-1", undefined],
    ["draft-2", true],
  ]);
});
