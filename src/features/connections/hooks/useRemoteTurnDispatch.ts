import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  Attachment,
  Block,
  ComposerTurnOptions,
  Session,
  WorkspaceMode,
} from "../../sessions/model/session";
import type { ApprovalDecision, UserQuestionReply } from "../../../integrations/harness";
import { temporaryWorktreeBranchName } from "../../source-control/model/worktrees";
import { uploadRemoteAttachments } from "../data/remoteAttachments";
import { createRemoteWorktree, dispatchRemoteCommand } from "../data/remoteSessionClient";
import {
  clearPendingRemoteCommand,
  pendingRemoteCommand,
  pendingRemoteFollowup,
  rememberRemotePendingWorktree,
  remotePendingWorktree,
  savePendingRemoteCommand,
} from "../model/connections";
import type {
  CommandReceipt,
  HostCommand,
  HostSession,
  RemoteAttachment,
  RemoteMachine,
} from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import {
  remoteDraftSnapshot,
  remoteSessionActivity,
  type RemoteConfiguration,
  type RemoteOptimisticTurn,
  type RemoteStartingTurn,
  type RemoteUnseenSend,
} from "../model/remoteSessionProjection";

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
  const [selectedCwd, setSelectedCwd] = useState(
    () => remotePendingWorktree(shell.id) ?? project.cwd,
  );
  const [draftWorkspaceMode, setDraftWorkspaceMode] =
    useState<WorkspaceMode>("current");
  const [draftWorktreeBase, setDraftWorktreeBase] = useState("HEAD");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const preparingRef = useRef(false);
  const [unseenSend, setUnseenSend] = useState<RemoteUnseenSend>();
  const [starting, setStarting] = useState<RemoteStartingTurn>();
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

  const executionCwd = hostSession?.cwd ?? selectedCwd;
  const activeSessionId = hostSession?.id ?? sessionId;
  const activity = remoteSessionActivity({
    hostSession,
    pending,
    unseenSend,
    starting,
    activeSessionId,
  });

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

  const message = (
    id: string,
    text: string,
    commandId: string = crypto.randomUUID(),
    attachments: RemoteAttachment[] = [],
    intent: "default" | "plan" | "build" = "default",
    draftBlockId?: string,
    planBlockId?: string,
  ): Extract<HostCommand, { type: "send" | "compact" }> =>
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

  const optimisticTurn = (
    text: string,
    attachments: Attachment[] = [],
    intent: "default" | "plan" | "build" = "default",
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

  const run = async (
    command: HostCommand,
    optimistic?: RemoteOptimisticTurn,
    followup?: HostCommand,
  ): Promise<CommandReceipt | undefined> => {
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
      if (command.type === "draft") {
        // Accepted drafts are actionable before the next snapshot arrives.
        setSnapshot((current) =>
          remoteDraftSnapshot({
            current,
            shell,
            sessionId: command.sessionId,
            projectId: project.projectId,
            cwd: selectedCwd,
            configuration,
            command,
            attachments: optimistic?.attachments ?? [],
          }),
        );
        setStarting(undefined);
      }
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
        (await uploadRemoteAttachments(machine.id, turn.attachments)));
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

  const startSession = async (turn: RemoteOptimisticTurn) => {
    const version = bindingVersion.current;
    try {
      const uploaded = await uploadRemoteAttachments(
        machine.id,
        turn.attachments,
      );
      if (version !== bindingVersion.current) return;
      let worktreeCwd = selectedCwd;
      let autoWorktreeBranch: string | undefined;
      if (draftWorkspaceMode === "worktree") {
        try {
          const tree = await createRemoteWorktree(machine.id, {
            projectId: project.projectId,
            cwd: selectedCwd,
            branch: temporaryWorktreeBranchName(),
            base: draftWorktreeBase,
            existing: false,
          });
          if (version !== bindingVersion.current) return;
          worktreeCwd = tree.path;
          autoWorktreeBranch = tree.branch ?? undefined;
          rememberRemotePendingWorktree(shell.id, tree.path);
          if (alive.current) {
            setSelectedCwd(tree.path);
            setDraftWorkspaceMode("current");
          }
        } catch (reason) {
          if (alive.current && version === bindingVersion.current) {
            setError(String(reason));
            setStarting({ ...turn, failed: true });
          }
          return;
        }
      }
      const followup: Exclude<HostCommand, { type: "create" }> = turn.draft
        ? {
            type: "draft",
            commandId: turn.commandId,
            sessionId: "",
            text: turn.text,
            attachments: uploaded,
          }
        : message(
            "",
            turn.text,
            turn.commandId,
            uploaded,
            turn.intent,
            turn.draftBlockId,
            turn.planBlockId,
          );
      const receipt = await run(
        {
          type: "create",
          commandId: crypto.randomUUID(),
          projectId: project.projectId,
          ...(worktreeCwd !== project.cwd ? { worktreeCwd } : {}),
          ...(autoWorktreeBranch ? { autoWorktreeBranch } : {}),
          harness: draft.harness,
          model: draft.model,
          modelSettings: draft.settings,
          runtimeMode: draft.mode,
        },
        turn,
        followup,
      );
      if (version !== bindingVersion.current) return;
      if (!receipt) {
        if (alive.current) setStarting({ ...turn, failed: true });
        return;
      }
      const sent = await run({ ...followup, sessionId: receipt.sessionId }, turn);
      if (alive.current && version === bindingVersion.current)
        if (!sent) setStarting({ ...turn, failed: true });
    } catch (reason) {
      if (alive.current && version === bindingVersion.current) {
        setError(String(reason));
        setStarting({ ...turn, failed: true });
      }
    } finally {
      preparingRef.current = false;
    }
  };

  const submit = (
    text: string,
    attachments: Attachment[] = [],
    options?: ComposerTurnOptions,
    asDraft = false,
    planBlockId?: string,
  ): boolean => {
    if (
      !online ||
      sending ||
      preparingRef.current ||
      pending ||
      activity.busy ||
      (!text.trim() && !attachments.length)
    )
      return false;
    const intent =
      options?.intent === "plan" || options?.intent === "build"
        ? options.intent
        : "default";
    const turn = optimisticTurn(
      text,
      attachments,
      intent,
      asDraft,
      options?.draftBlockId,
      planBlockId,
    );
    preparingRef.current = true;
    setStarting(turn);
    if (!hostSession) {
      if (sessionId || !draft.model) {
        preparingRef.current = false;
        setStarting(undefined);
        return false;
      }
      void startSession(turn);
      return true;
    }
    if (hasPendingConfiguration) {
      preparingRef.current = false;
      setStarting(undefined);
      return false;
    }
    const version = bindingVersion.current;
    void dispatchTurn(hostSession.id, turn)
      .then((receipt) => {
        if (alive.current && version === bindingVersion.current)
          if (!receipt) setStarting({ ...turn, failed: true });
      })
      .catch((reason) => {
        if (alive.current && version === bindingVersion.current) {
          setError(String(reason));
          setStarting({ ...turn, failed: true });
        }
      })
      .finally(() => {
        preparingRef.current = false;
      });
    return true;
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

  const retryFailedTurn = () => {
    if (!starting) return;
    const turn = { ...starting, failed: false };
    setStarting(turn);
    preparingRef.current = true;
    if (!sessionId) void startSession(turn);
    else
      void dispatchTurn(sessionId, turn)
        .then((sent) => {
          if (alive.current)
            if (!sent) setStarting({ ...turn, failed: true });
        })
        .catch((reason) => {
          if (alive.current) {
            setError(String(reason));
            setStarting({ ...turn, failed: true });
          }
        })
        .finally(() => {
          preparingRef.current = false;
        });
  };

  const saveDraft = (text: string, attachments: Attachment[]) =>
    submit(text, attachments, undefined, true);

  const compact = () => {
    if (
      !hostSession ||
      activity.busy ||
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

  const resetForHistory = (
    nextSessionId: string | undefined,
    changed: boolean,
  ) => {
    if (changed) {
      setStarting(undefined);
      setUnseenSend(undefined);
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
    starting,
    unseenSend,
    sending,
    activity,
    busy: activity.busy,
    executionCwd,
    selectedCwd,
    setSelectedCwd,
    draftWorkspaceMode,
    setDraftWorkspaceMode,
    draftWorktreeBase,
    setDraftWorktreeBase,
    run,
    submit,
    saveDraft,
    compact,
    retryPending,
    retryFailedTurn,
    stop,
    approve,
    answer,
    resetForHistory,
  };
}
