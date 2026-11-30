import type { Dispatch, SetStateAction } from "react";
import type {
  ApprovalDecision,
  UserQuestionReply,
} from "../../../integrations/harness";
import type {
  Attachment,
  Block,
  Session,
} from "../../sessions/model/session";
import { dispatchRemoteCommand } from "../data/remoteSessionClient";
import {
  clearPendingRemoteCommand,
  pendingRemoteCommand,
  pendingRemoteFollowup,
  savePendingRemoteCommand,
} from "../data/remoteConnectionBridge";
import type {
  CommandReceipt,
  HostCommand,
  HostSession,
  RemoteAttachment,
  RemoteMachine,
} from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import type {
  RemoteOptimisticTurn,
  RemoteStartingTurn,
  RemoteUnseenSend,
} from "../model/remoteSessionProjection";

export type RemoteTurnRunner = (
  command: HostCommand,
  optimistic?: RemoteOptimisticTurn,
  followup?: HostCommand,
) => Promise<CommandReceipt | undefined>;

export type RemoteMessageBuilder = (
  id: string,
  text: string,
  commandId?: string,
  attachments?: RemoteAttachment[],
  intent?: "default" | "plan" | "build",
  draftBlockId?: string,
  planBlockId?: string,
) => Extract<HostCommand, { type: "send" | "compact" }>;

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

/** Every host command goes through one dispatch path so the durable outbox,
 * the binding version and the sending flag are handled the same way. */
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
  const message: RemoteMessageBuilder = (
    id,
    text,
    commandId = crypto.randomUUID(),
    attachments = [],
    intent = "default",
    draftBlockId,
    planBlockId,
  ) =>
    text.trim().toLowerCase() === "/compact" &&
    !attachments.length &&
    !draftBlockId &&
    intent === "default"
      ? { type: "compact", commandId, sessionId: id }
      : {
          type: "send",
          commandId,
          sessionId: id,
          text,
          attachments,
          intent,
          ...(draftBlockId ? { draftBlockId } : {}),
          ...(planBlockId ? { planBlockId } : {}),
        };

  const run: RemoteTurnRunner = async (command, optimistic, followup) => {
    if (sendingRef.current) return undefined;
    const version = bindingVersion.current;
    sendingRef.current = true;
    setSending(true);
    setError("");
    if (command.type === "send" || command.type === "compact")
      setUnseenSend((current) =>
        current?.commandId === command.commandId
          ? current
          : {
              sessionId: command.sessionId,
              commandId: command.commandId,
              text: command.type === "send" ? command.text : "/compact",
              attachments: optimistic?.attachments ?? [],
              startedAt: optimistic?.startedAt ?? Date.now(),
              turnModel: optimistic?.turnModel ?? selectedTurnModel(),
              draftBlockId:
                command.type === "send" ? command.draftBlockId : undefined,
            },
      );
    // Keep the original ID across disconnects and app restarts. An ambiguous
    // response is retried explicitly instead of silently sending a new prompt.
    try {
      savePendingRemoteCommand(
        project.key,
        machine.environmentId,
        command,
        shell.id,
        followup,
      );
      setPending(command);
      const receipt = await dispatchRemoteCommand(machine.id, command);
      if (command.type === "create") {
        const next = pendingRemoteFollowup(
          project.key,
          machine.environmentId,
          command.commandId,
        );
        if (next && next.type !== "create")
          savePendingRemoteCommand(
            project.key,
            machine.environmentId,
            { ...next, sessionId: receipt.sessionId },
            shell.id,
          );
        if (version === bindingVersion.current)
          openSession(receipt.sessionId);
      }
      clearPendingRemoteCommand(
        project.key,
        machine.environmentId,
        command.commandId,
      );
      if (!alive.current || version !== bindingVersion.current) return receipt;
      if (command.type === "draft")
        // Accepted drafts are actionable before the next snapshot arrives.
        acceptDraft(command, optimistic?.attachments ?? []);
      setPending(
        pendingRemoteCommand(
          project.key,
          machine.environmentId,
          command.type === "create" ? receipt.sessionId : (sessionId ?? null),
          shell.id,
        ),
      );
      refreshSnapshot();
      return receipt;
    } catch (reason) {
      if (!alive.current || version !== bindingVersion.current)
        return undefined;
      const text = String(reason);
      if (text.includes("Host rejected request:")) {
        if (command.type === "send" || command.type === "compact")
          setUnseenSend((current) =>
            current?.commandId === command.commandId ? undefined : current,
          );
        clearPendingRemoteCommand(
          project.key,
          machine.environmentId,
          command.commandId,
        );
        setPending(
          pendingRemoteCommand(
            project.key,
            machine.environmentId,
            sessionId ?? null,
            shell.id,
          ),
        );
      }
      setError(text.replace(/^Error: /, ""));
      return undefined;
    } finally {
      sendingRef.current = false;
      if (alive.current) setSending(false);
    }
  };

  const dispatchTurn = async (
    id: string,
    turn: RemoteOptimisticTurn,
    uploaded?: RemoteAttachment[],
  ) => {
    const version = bindingVersion.current;
    const refs = turn.draftBlockId
      ? []
      : (uploaded ??
        (await uploadAttachments(turn.attachments)));
    if (!alive.current || version !== bindingVersion.current) return undefined;
    return run(
      turn.draft
        ? {
            type: "draft",
            commandId: turn.commandId,
            sessionId: id,
            text: turn.text,
            attachments: refs,
          }
        : message(
            id,
            turn.text,
            turn.commandId,
            refs,
            turn.intent,
            turn.draftBlockId,
            turn.planBlockId,
          ),
      turn,
    );
  };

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
    void run(message(hostSession.id, "/compact"));
    return true;
  };

  const stop = () => {
    if (hostSession?.busy && snapshot?.runId)
      void run({
        type: "cancel",
        commandId: crypto.randomUUID(),
        sessionId: hostSession.id,
        runId: snapshot.runId,
      });
  };

  const approve = (requestId: number, decision: ApprovalDecision) => {
    if (!hostSession || !snapshot?.runId) return;
    void run({
      type: "approve",
      commandId: crypto.randomUUID(),
      sessionId: hostSession.id,
      runId: snapshot.runId,
      requestId,
      decision,
    });
  };

  const answer = (requestId: number, reply: UserQuestionReply) => {
    if (!hostSession || !snapshot?.runId) return;
    void run({
      type: "answer",
      commandId: crypto.randomUUID(),
      sessionId: hostSession.id,
      runId: snapshot.runId,
      requestId,
      reply,
    });
  };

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
