import type { Dispatch, SetStateAction } from "react";
import type { Attachment, Block, Session } from "../../sessions/model/session";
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
  RemoteAttachment,
  RemoteMachine,
} from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import type {
  RemoteOptimisticTurn,
  RemoteUnseenSend,
} from "../model/remoteSessionProjection";
import { remoteTurnMessage } from "./remoteTurnMessages";

export type RemoteTurnRunner = (
  command: HostCommand,
  optimistic?: RemoteOptimisticTurn,
  followup?: HostCommand,
) => Promise<CommandReceipt | undefined>;

type RemoteTurnRunnerOptions = {
  shell: Session;
  machine: RemoteMachine;
  project: RemoteProject;
  sessionId: string | undefined;
  bindingVersion: { current: number };
  alive: { current: boolean };
  selectedTurnModel: () => NonNullable<Block["turnModel"]>;
  setError: (message: string) => void;
  refreshSnapshot: () => void;
  openSession: (id: string) => void;
  setPending: Dispatch<SetStateAction<HostCommand | undefined>>;
  setSending: Dispatch<SetStateAction<boolean>>;
  sendingRef: { current: boolean };
  setUnseenSend: Dispatch<SetStateAction<RemoteUnseenSend | undefined>>;
  acceptDraft: (
    command: Extract<HostCommand, { type: "draft" }>,
    attachments: Attachment[],
  ) => void;
  uploadAttachments: (attachments: Attachment[]) => Promise<RemoteAttachment[]>;
};

/** Every host command goes through one dispatch path so the durable outbox,
 * the binding version and the sending flag are handled the same way. */
export function createRemoteTurnRunner({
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
}: RemoteTurnRunnerOptions) {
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
      : (uploaded ?? (await uploadAttachments(turn.attachments)));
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
        : remoteTurnMessage(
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

  return { run, dispatchTurn };
}
