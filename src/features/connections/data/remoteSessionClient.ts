import { loadRemoteSession, remoteRequest } from "./remoteConnectionBridge";
import {
  REMOTE_PROVIDERS,
  type CommandReceipt,
  type HostCommand,
  type HostDescriptor,
  type HostModelCatalog,
  type HostSession,
  type HostWorktree,
} from "../model/protocol";

/** Calls the host through the bridge; the UI never builds an IPC payload. */
export function describeRemoteHost(
  machineId: string,
): Promise<HostDescriptor> {
  return remoteRequest<HostDescriptor>(machineId, "environment.describe", {
    supportedProviders: REMOTE_PROVIDERS,
  });
}

export function loadRemoteSnapshot(
  machineId: string,
  sessionId: string,
  known?: HostSession,
): Promise<HostSession> {
  return loadRemoteSession(machineId, sessionId, known);
}

export function listRemoteModels(
  machineId: string,
  projectId: string,
): Promise<HostModelCatalog> {
  return remoteRequest<HostModelCatalog>(machineId, "models.list", {
    projectId,
  });
}

export function dispatchRemoteCommand(
  machineId: string,
  command: HostCommand,
): Promise<CommandReceipt> {
  return remoteRequest<CommandReceipt>(
    machineId,
    "commands.dispatch",
    command,
  );
}

export function deleteRemoteSession(
  machineId: string,
  projectId: string,
  sessionId: string,
): Promise<void> {
  return remoteRequest<void>(machineId, "sessions.delete", {
    projectId,
    sessionId,
  });
}

export type RemoteWorktreeRequest = {
  projectId: string;
  cwd: string;
  branch: string;
  base: string;
  existing: false;
};

export function createRemoteWorktree(
  machineId: string,
  request: RemoteWorktreeRequest,
): Promise<HostWorktree> {
  return remoteRequest<HostWorktree>(
    machineId,
    "git.worktreeCreate",
    request,
  );
}
