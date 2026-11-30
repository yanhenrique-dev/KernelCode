import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  Attachment,
  Block,
  Session,
  WorkspaceMode,
} from "../../sessions/model/session";
import { remotePendingWorktree } from "../data/remoteConnectionBridge";
import type { HostCommand, HostSession } from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import {
  remoteDraftSnapshot,
  type RemoteConfiguration,
  type RemoteOptimisticTurn,
  type RemoteStartingTurn,
  type RemoteUnseenSend,
} from "../model/remoteSessionProjection";

type RemoteTurnOptimisticOptions = {
  shell: Session;
  project: RemoteProject;
  hostSession: Session | undefined;
  setSnapshot: Dispatch<SetStateAction<HostSession | undefined>>;
  configuration: RemoteConfiguration;
  selectedTurnModel: () => NonNullable<Block["turnModel"]>;
};

/** The turn this client believes is in flight, plus the reconciliation that
 * drops it once the host echoes its block. A draft accepted by the host is
 * projected locally so it is actionable before the next snapshot arrives. */
export function useRemoteTurnOptimistic({
  shell,
  project,
  hostSession,
  setSnapshot,
  configuration,
  selectedTurnModel,
}: RemoteTurnOptimisticOptions) {
  const [selectedCwd, setSelectedCwd] = useState(
    () => remotePendingWorktree(shell.id) ?? project.cwd,
  );
  const [draftWorkspaceMode, setDraftWorkspaceMode] =
    useState<WorkspaceMode>("current");
  const [draftWorktreeBase, setDraftWorktreeBase] = useState("HEAD");
  const [unseenSend, setUnseenSend] = useState<RemoteUnseenSend>();
  const [starting, setStarting] = useState<RemoteStartingTurn>();

  // An accepted turn stays on screen until a sync shows the host's copy, so
  // the transcript never drops it for a moment in between.
  useEffect(() => {
    if (
      starting &&
      !starting.failed &&
      hostSession?.blocks.some((block) => block.id === starting.commandId)
    )
      setStarting(undefined);
  }, [hostSession, starting]);

  useEffect(() => {
    if (
      unseenSend &&
      hostSession?.id === unseenSend.sessionId &&
      hostSession.blocks.some((block) => block.id === unseenSend.commandId)
    )
      setUnseenSend((current) =>
        current?.commandId === unseenSend.commandId ? undefined : current,
      );
  }, [hostSession, unseenSend]);

  const optimisticTurn = (
    text: string,
    attachments: Attachment[] = [],
    intent: RemoteOptimisticTurn["intent"] = "default",
    isDraft = false,
    draftBlockId?: string,
    planBlockId?: string,
  ): RemoteOptimisticTurn => ({
    commandId: crypto.randomUUID(),
    text,
    attachments,
    intent,
    draft: isDraft,
    draftBlockId,
    planBlockId,
    startedAt: Date.now(),
    turnModel: selectedTurnModel(),
  });

  const acceptDraft = (
    command: Extract<HostCommand, { type: "draft" }>,
    attachments: Attachment[],
  ) => {
    setSnapshot((current) =>
      remoteDraftSnapshot({
        current,
        shell,
        sessionId: command.sessionId,
        projectId: project.projectId,
        cwd: selectedCwd,
        configuration,
        command,
        attachments,
      }),
    );
    setStarting(undefined);
  };

  const resetTransient = () => {
    setStarting(undefined);
    setUnseenSend(undefined);
  };

  return {
    selectedCwd,
    setSelectedCwd,
    draftWorkspaceMode,
    setDraftWorkspaceMode,
    draftWorktreeBase,
    setDraftWorktreeBase,
    starting,
    setStarting,
    unseenSend,
    setUnseenSend,
    optimisticTurn,
    acceptDraft,
    resetTransient,
  };
}
