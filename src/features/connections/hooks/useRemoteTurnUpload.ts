import type { Dispatch, SetStateAction } from "react";
import type {
  Attachment,
  WorkspaceMode,
} from "../../sessions/model/session";
import { temporaryWorktreeBranchName } from "../../source-control/model/worktrees";
import { uploadRemoteAttachments } from "../data/remoteAttachments";
import { createRemoteWorktree } from "../data/remoteSessionClient";
import { rememberRemotePendingWorktree } from "../data/remoteConnectionBridge";
import type { RemoteProject } from "../model/remoteProjects";
import type {
  RemoteOptimisticTurn,
  RemoteStartingTurn,
} from "../model/remoteSessionProjection";

export type RemoteWorktreePreparation =
  | { status: "ready"; cwd: string; branch?: string }
  | { status: "failed" }
  | { status: "aborted" };

type RemoteTurnUploadOptions = {
  machineId: string;
  shellId: string;
  project: RemoteProject;
  selectedCwd: string;
  draftWorkspaceMode: WorkspaceMode;
  draftWorktreeBase: string;
  setSelectedCwd: (path: string) => void;
  setDraftWorkspaceMode: (mode: WorkspaceMode) => void;
  setError: (message: string) => void;
  setStarting: Dispatch<SetStateAction<RemoteStartingTurn | undefined>>;
  bindingVersion: { current: number };
  alive: { current: boolean };
};

/** Bytes travel to the host before any command references them. A first turn
 * may also ask the host for an automatic worktree, whose path then becomes the
 * cwd of the create command. */
export function useRemoteTurnUpload({
  machineId,
  shellId,
  project,
  selectedCwd,
  draftWorkspaceMode,
  draftWorktreeBase,
  setSelectedCwd,
  setDraftWorkspaceMode,
  setError,
  setStarting,
  bindingVersion,
  alive,
}: RemoteTurnUploadOptions) {
  const uploadAttachments = (attachments: Attachment[]) =>
    uploadRemoteAttachments(machineId, attachments);

  const prepareWorktree = async (
    turn: RemoteOptimisticTurn,
    version: number,
  ): Promise<RemoteWorktreePreparation> => {
    if (draftWorkspaceMode !== "worktree")
      return { status: "ready", cwd: selectedCwd };
    try {
      const tree = await createRemoteWorktree(machineId, {
        projectId: project.projectId,
        cwd: selectedCwd,
        branch: temporaryWorktreeBranchName(),
        base: draftWorktreeBase,
        existing: false,
      });
      if (version !== bindingVersion.current) return { status: "aborted" };
      rememberRemotePendingWorktree(shellId, tree.path);
      if (alive.current) {
        setSelectedCwd(tree.path);
        setDraftWorkspaceMode("current");
      }
      return {
        status: "ready",
        cwd: tree.path,
        branch: tree.branch ?? undefined,
      };
    } catch (reason) {
      if (alive.current && version === bindingVersion.current) {
        setError(String(reason));
        setStarting({ ...turn, failed: true });
        return { status: "failed" };
      }
      return { status: "aborted" };
    }
  };

  return { uploadAttachments, prepareWorktree };
}
