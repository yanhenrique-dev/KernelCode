// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HostCommand } from "./protocol";
import {
  clearPendingRemoteCommand,
  knownRemoteMachine,
  pendingRemoteCommand,
  pendingRemoteFollowup,
  rememberRemotePendingWorktree,
  rememberRemoteSession,
  remotePendingWorktree,
  remoteSessionFor,
  remoteTabCwd,
  savePendingRemoteCommand,
} from "./connections";

const TAB_KEY = "kernelcode.remote-tabs.v2";
const WORKTREE_KEY = "kernelcode.remote-pending-worktrees.v1";

const createCommand: HostCommand = {
  type: "create",
  commandId: "cmd-create",
  projectId: "project-1",
  harness: "opencode",
  model: "model-1",
  runtimeMode: "full-access",
};

const sendCommand: HostCommand = {
  type: "send",
  commandId: "cmd-send",
  sessionId: "session-1",
  text: "hello",
};

beforeEach(() => {
  localStorage.clear();
});

describe("remote worktree selection", () => {
  it("remembers a checkout per shell and clears it when the path is omitted", () => {
    rememberRemotePendingWorktree("shell-1", "/repo/wt-a");
    expect(remotePendingWorktree("shell-1")).toBe("/repo/wt-a");
    expect(remotePendingWorktree("shell-2")).toBeUndefined();

    rememberRemotePendingWorktree("shell-1");
    expect(remotePendingWorktree("shell-1")).toBeUndefined();
  });

  it("survives a corrupt storage value", () => {
    localStorage.setItem(WORKTREE_KEY, "not-json");
    expect(remotePendingWorktree("shell-1")).toBeUndefined();
  });

  it("uses the pending checkout when the tab has no session yet", () => {
    rememberRemotePendingWorktree("shell-1", "/repo/wt-b");
    expect(remoteTabCwd("project-1", "shell-1")).toBe("/repo/wt-b");
    expect(remoteTabCwd("project-1")).toBeUndefined();
  });
});

describe("remote tab selection", () => {
  it("remembers the host session for a shell and clears it", () => {
    rememberRemoteSession("shell-1", "session-1");
    expect(remoteSessionFor("shell-1")).toBe("session-1");

    rememberRemoteSession("shell-1");
    expect(remoteSessionFor("shell-1")).toBeUndefined();
  });

  it("announces a selection change", () => {
    const listener = vi.fn();
    window.addEventListener("kernelcode:remote-history", listener);
    try {
      rememberRemoteSession("shell-1", "session-1");
    } finally {
      window.removeEventListener("kernelcode:remote-history", listener);
    }
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("survives a corrupt storage value", () => {
    localStorage.setItem(TAB_KEY, "not-json");
    expect(remoteSessionFor("shell-1")).toBeUndefined();
  });
});

describe("remote command outbox", () => {
  it("finds a pending create command by shell", () => {
    savePendingRemoteCommand("project-1", "machine-1", createCommand, "shell-1");

    expect(pendingRemoteCommand("project-1", "machine-1", null, "shell-1")).toEqual(
      createCommand,
    );
    expect(
      pendingRemoteCommand("project-1", "machine-1", null, "shell-2"),
    ).toBeUndefined();
  });

  it("finds a pending command by session and keeps its follow-up", () => {
    savePendingRemoteCommand(
      "project-1",
      "machine-1",
      sendCommand,
      "shell-1",
      createCommand,
    );

    expect(
      pendingRemoteCommand("project-1", "machine-1", "session-1"),
    ).toEqual(sendCommand);
    expect(
      pendingRemoteFollowup("project-1", "machine-1", "cmd-send"),
    ).toEqual(createCommand);
  });

  it("clears only the command that was acknowledged", () => {
    savePendingRemoteCommand("project-1", "machine-1", createCommand, "shell-1");
    savePendingRemoteCommand("project-1", "machine-1", sendCommand, "shell-1");

    clearPendingRemoteCommand("project-1", "machine-1", "cmd-create");

    expect(
      pendingRemoteCommand("project-1", "machine-1", null, "shell-1"),
    ).toBeUndefined();
    expect(
      pendingRemoteCommand("project-1", "machine-1", "session-1"),
    ).toEqual(sendCommand);
  });

  it("ignores corrupt outbox entries instead of throwing", () => {
    const prefix = `kernelcode.remote-command.v1:${JSON.stringify(["project-1", "machine-1"])}:`;
    localStorage.setItem(`${prefix}cmd-create`, "null");
    localStorage.setItem(`${prefix}cmd-send`, "not-json");

    expect(
      pendingRemoteCommand("project-1", "machine-1", null, "shell-1"),
    ).toBeUndefined();
    expect(
      pendingRemoteFollowup("project-1", "machine-1", "cmd-send"),
    ).toBeUndefined();
  });

  it("does not mix environments", () => {
    savePendingRemoteCommand("project-1", "machine-1", createCommand, "shell-1");

    expect(
      pendingRemoteCommand("project-1", "machine-2", null, "shell-1"),
    ).toBeUndefined();
  });
});

describe("known machines", () => {
  it("returns nothing before the machine list is loaded", () => {
    expect(knownRemoteMachine("environment-1")).toBeUndefined();
  });
});
