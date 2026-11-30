import type { Dispatch, SetStateAction } from "react";
import type {
  ApprovalDecision,
  UserQuestionReply,
} from "../../../integrations/harness";
import type { Session } from "../../sessions/model/session";
import { pendingRemoteCommand } from "../data/remoteConnectionBridge";
import type {
  HostCommand,
  HostSession,
  RemoteMachine,
} from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import type { RemoteStartingTurn } from "../model/remoteSessionProjection";
import {
  remoteAnswerCommand,
  remoteApproveCommand,
  remoteCancelCommand,
  remoteTurnMessage,
} from "./remoteTurnMessages";
import type { RemoteTurnRunner } from "./remoteTurnRunner";

type RemoteTurnHostActionsOptions = {
  shell: Session;
  machine: RemoteMachine;
  project: RemoteProject;
  hostSession: Session | undefined;
  snapshot: HostSession | undefined;
  pending: HostCommand | undefined;
  bindingVersion: { current: number };
  online: boolean;
  busy: boolean;
  hasPendingConfiguration: boolean;
  setStarting: Dispatch<SetStateAction<RemoteStartingTurn | undefined>>;
  sendingRef: { current: boolean };
  run: RemoteTurnRunner;
};

/** Host actions are only valid against an existing session or run. Keeping
 * their guards here leaves the command runner focused on the outbox. */
export function createRemoteTurnHostActions({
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
}: RemoteTurnHostActionsOptions) {
  const retryPending = async () => {
    if (!pending || sendingRef.current) return;
    const version = bindingVersion.current;
    setStarting((current) =>
      current ? { ...current, failed: false } : current,
    );
    const receipt = await run(pending);
    if (
      receipt &&
      pending.type === "create" &&
      version === bindingVersion.current
    ) {
      const next = pendingRemoteCommand(
        project.key,
        machine.environmentId,
        receipt.sessionId,
        shell.id,
      );
      if (next) await run(next);
    }
  };

  const compact = () => {
    if (
      !hostSession ||
      busy ||
      pending ||
      hasPendingConfiguration ||
      !online
    )
      return false;
    void run(remoteTurnMessage(hostSession.id, "/compact"));
    return true;
  };

  const stop = () => {
    if (hostSession?.busy && snapshot?.runId)
      void run(remoteCancelCommand(hostSession.id, snapshot.runId));
  };

  const approve = (requestId: number, decision: ApprovalDecision) => {
    if (!hostSession || !snapshot?.runId) return;
    void run(
      remoteApproveCommand(
        hostSession.id,
        snapshot.runId,
        requestId,
        decision,
      ),
    );
  };

  const answer = (requestId: number, reply: UserQuestionReply) => {
    if (!hostSession || !snapshot?.runId) return;
    void run(
      remoteAnswerCommand(hostSession.id, snapshot.runId, requestId, reply),
    );
  };

  return { compact, retryPending, stop, approve, answer };
}
