import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { Block, Session } from "../../sessions/model/session";
import { pendingRemoteCommand } from "../data/remoteConnectionBridge";
import type { HostSession, RemoteMachine } from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import {
  remoteSessionActivity,
  type RemoteConfiguration,
} from "../model/remoteSessionProjection";
import { useRemoteTurnCommands } from "./useRemoteTurnCommands";
import { useRemoteTurnCreate } from "./useRemoteTurnCreate";
import { useRemoteTurnOptimistic } from "./useRemoteTurnOptimistic";
import { useRemoteTurnUpload } from "./useRemoteTurnUpload";

type RemoteTurnDispatchOptions = {
  shell: Session;
  machine: RemoteMachine;
  project: RemoteProject;
  sessionId: string | undefined;
  hostSession: Session | undefined;
  snapshot: HostSession | undefined;
  setSnapshot: Dispatch<SetStateAction<HostSession | undefined>>;
  openSession: (id: string) => void;
  bindingVersion: { current: number };
  alive: { current: boolean };
  configuration: RemoteConfiguration;
  draft: RemoteConfiguration;
  hasPendingConfiguration: boolean;
  online: boolean;
  setError: (message: string) => void;
  refreshSnapshot: () => void;
  selectedTurnModel: () => NonNullable<Block["turnModel"]>;
};

/** Turns sent to a host: optimistic blocks, attachment uploads, the
 * create-then-followup handshake for a brand-new conversation, and the
 * durable retry path for an ambiguous dispatch. */
export function useRemoteTurnDispatch({
  shell,
  machine,
  project,
  sessionId,
  hostSession,
  snapshot,
  setSnapshot,
  openSession,
  bindingVersion,
  alive,
  configuration,
  draft,
  hasPendingConfiguration,
  online,
  setError,
  refreshSnapshot,
  selectedTurnModel,
}: RemoteTurnDispatchOptions) {
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const preparingRef = useRef(false);
  const [pending, setPending] = useState(() =>
    pendingRemoteCommand(
      project.key,
      machine.environmentId,
      sessionId ?? null,
      shell.id,
    ),
  );

  useEffect(() => {
    setPending(
      pendingRemoteCommand(
        project.key,
        machine.environmentId,
        sessionId ?? null,
        shell.id,
      ),
    );
  }, [project.key, machine.environmentId, sessionId]);

  const optimistic = useRemoteTurnOptimistic({
    shell,
    project,
    hostSession,
    setSnapshot,
    configuration,
    selectedTurnModel,
  });
  const upload = useRemoteTurnUpload({
    machineId: machine.id,
    shellId: shell.id,
    project,
    selectedCwd: optimistic.selectedCwd,
    draftWorkspaceMode: optimistic.draftWorkspaceMode,
    draftWorktreeBase: optimistic.draftWorktreeBase,
    setSelectedCwd: optimistic.setSelectedCwd,
    setDraftWorkspaceMode: optimistic.setDraftWorkspaceMode,
    setError,
    setStarting: optimistic.setStarting,
    bindingVersion,
    alive,
  });

  const executionCwd = hostSession?.cwd ?? optimistic.selectedCwd;
  const activeSessionId = hostSession?.id ?? sessionId;
  const activity = remoteSessionActivity({
    hostSession,
    pending,
    unseenSend: optimistic.unseenSend,
    starting: optimistic.starting,
    activeSessionId,
  });

  const commands = useRemoteTurnCommands({
    shell,
    machine,
    project,
    sessionId,
    hostSession,
    snapshot,
    pending,
    bindingVersion,
    alive,
    online,
    busy: activity.busy,
    hasPendingConfiguration,
    setError,
    refreshSnapshot,
    openSession,
    selectedTurnModel,
    setPending,
    setSending,
    sendingRef,
    setStarting: optimistic.setStarting,
    setUnseenSend: optimistic.setUnseenSend,
    acceptDraft: optimistic.acceptDraft,
    uploadAttachments: upload.uploadAttachments,
  });
  const create = useRemoteTurnCreate({
    project,
    draft,
    sessionId,
    hostSession,
    online,
    sending,
    pending,
    busy: activity.busy,
    hasPendingConfiguration,
    bindingVersion,
    alive,
    setError,
    starting: optimistic.starting,
    setStarting: optimistic.setStarting,
    preparingRef,
    optimisticTurn: optimistic.optimisticTurn,
    dispatchTurn: commands.dispatchTurn,
    run: commands.run,
    message: commands.message,
    uploadAttachments: upload.uploadAttachments,
    prepareWorktree: upload.prepareWorktree,
  });

  const resetForHistory = (
    nextSessionId: string | undefined,
    changed: boolean,
  ) => {
    if (changed) {
      optimistic.resetTransient();
      preparingRef.current = false;
    }
    setPending(
      pendingRemoteCommand(
        project.key,
        machine.environmentId,
        nextSessionId ?? null,
        shell.id,
      ),
    );
  };

  return {
    pending,
    starting: optimistic.starting,
    unseenSend: optimistic.unseenSend,
    sending,
    activity,
    busy: activity.busy,
    executionCwd,
    selectedCwd: optimistic.selectedCwd,
    setSelectedCwd: optimistic.setSelectedCwd,
    draftWorkspaceMode: optimistic.draftWorkspaceMode,
    setDraftWorkspaceMode: optimistic.setDraftWorkspaceMode,
    draftWorktreeBase: optimistic.draftWorktreeBase,
    setDraftWorktreeBase: optimistic.setDraftWorktreeBase,
    run: commands.run,
    submit: create.submit,
    saveDraft: create.saveDraft,
    compact: commands.compact,
    retryPending: commands.retryPending,
    retryFailedTurn: create.retryFailedTurn,
    stop: commands.stop,
    approve: commands.approve,
    answer: commands.answer,
    resetForHistory,
  };
}
