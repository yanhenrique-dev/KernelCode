import type { Dispatch, SetStateAction } from "react";
import type { Attachment, Block, Session } from "../../sessions/model/session";
import type {
  HostCommand,
  HostSession,
  RemoteAttachment,
  RemoteMachine,
} from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import type {
  RemoteStartingTurn,
  RemoteUnseenSend,
} from "../model/remoteSessionProjection";
import { createRemoteTurnHostActions } from "./remoteTurnHostActions";
import {
  remoteTurnMessage,
  type RemoteMessageBuilder,
} from "./remoteTurnMessages";
import { createRemoteTurnRunner } from "./remoteTurnRunner";

export type { RemoteMessageBuilder } from "./remoteTurnMessages";
export type { RemoteTurnRunner } from "./remoteTurnRunner";

type RemoteTurnCommandsOptions = {
  shell: Session;
  machine: RemoteMachine;
  project: RemoteProject;
  sessionId: string | undefined;
  hostSession: Session | undefined;
  snapshot: HostSession | undefined;
  pending: HostCommand | undefined;
  bindingVersion: { current: number };
  alive: { current: boolean };
  online: boolean;
  busy: boolean;
  hasPendingConfiguration: boolean;
  setError: (message: string) => void;
  refreshSnapshot: () => void;
  openSession: (id: string) => void;
  selectedTurnModel: () => NonNullable<Block["turnModel"]>;
  setPending: Dispatch<SetStateAction<HostCommand | undefined>>;
  setSending: Dispatch<SetStateAction<boolean>>;
  sendingRef: { current: boolean };
  setStarting: Dispatch<SetStateAction<RemoteStartingTurn | undefined>>;
  setUnseenSend: Dispatch<SetStateAction<RemoteUnseenSend | undefined>>;
  acceptDraft: (
    command: Extract<HostCommand, { type: "draft" }>,
    attachments: Attachment[],
  ) => void;
  uploadAttachments: (attachments: Attachment[]) => Promise<RemoteAttachment[]>;
};

/** Public composition for remote turns. The durable outbox lives in
 * `remoteTurnRunner`, while session-scoped host actions live in
 * `remoteTurnHostActions`; callers see one stable command surface. */
export function useRemoteTurnCommands({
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
  busy,
  hasPendingConfiguration,
  setError,
  refreshSnapshot,
  openSession,
  selectedTurnModel,
  setPending,
  setSending,
  sendingRef,
  setStarting,
  setUnseenSend,
  acceptDraft,
  uploadAttachments,
}: RemoteTurnCommandsOptions) {
  const message: RemoteMessageBuilder = remoteTurnMessage;
  const { run, dispatchTurn } = createRemoteTurnRunner({
    shell,
    machine,
    project,
    sessionId,
    bindingVersion,
    alive,
    selectedTurnModel,
    setError,
    refreshSnapshot,
    openSession,
    setPending,
    setSending,
    sendingRef,
    setUnseenSend,
    acceptDraft,
    uploadAttachments,
  });
  const { compact, retryPending, stop, approve, answer } =
    createRemoteTurnHostActions({
      shell,
      machine,
      project,
      hostSession,
      snapshot,
      pending,
      bindingVersion,
      online,
      busy,
      hasPendingConfiguration,
      setStarting,
      sendingRef,
      run,
    });

  return {
    message,
    run,
    dispatchTurn,
    compact,
    retryPending,
    stop,
    approve,
    answer,
  };
}
