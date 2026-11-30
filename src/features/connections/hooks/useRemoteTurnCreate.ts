import type { Dispatch, SetStateAction } from "react";
import type {
  Attachment,
  ComposerTurnOptions,
  Session,
} from "../../sessions/model/session";
import type {
  CommandReceipt,
  HostCommand,
  RemoteAttachment,
} from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import type {
  RemoteConfiguration,
  RemoteOptimisticTurn,
  RemoteStartingTurn,
} from "../model/remoteSessionProjection";
import type {
  RemoteMessageBuilder,
  RemoteTurnRunner,
} from "./useRemoteTurnCommands";
import type { RemoteWorktreePreparation } from "./useRemoteTurnUpload";

type RemoteTurnCreateOptions = {
  project: RemoteProject;
  draft: RemoteConfiguration;
  sessionId: string | undefined;
  hostSession: Session | undefined;
  online: boolean;
  sending: boolean;
  pending: HostCommand | undefined;
  busy: boolean;
  hasPendingConfiguration: boolean;
  bindingVersion: { current: number };
  alive: { current: boolean };
  setError: (message: string) => void;
  starting: RemoteStartingTurn | undefined;
  setStarting: Dispatch<SetStateAction<RemoteStartingTurn | undefined>>;
  preparingRef: { current: boolean };
  optimisticTurn: (
    text: string,
    attachments?: Attachment[],
    intent?: RemoteOptimisticTurn["intent"],
    isDraft?: boolean,
    draftBlockId?: string,
    planBlockId?: string,
  ) => RemoteOptimisticTurn;
  dispatchTurn: (
    id: string,
    turn: RemoteOptimisticTurn,
    uploaded?: RemoteAttachment[],
  ) => Promise<CommandReceipt | undefined>;
  run: RemoteTurnRunner;
  message: RemoteMessageBuilder;
  uploadAttachments: (
    attachments: RemoteOptimisticTurn["attachments"],
  ) => Promise<RemoteAttachment[]>;
  prepareWorktree: (
    turn: RemoteOptimisticTurn,
    version: number,
  ) => Promise<RemoteWorktreePreparation>;
};

/** A new remote conversation is created with the draft configuration, then the
 * first turn is sent to the returned session id under the same command id. */
export function useRemoteTurnCreate({
  project,
  draft,
  sessionId,
  hostSession,
  online,
  sending,
  pending,
  busy,
  hasPendingConfiguration,
  bindingVersion,
  alive,
  setError,
  starting,
  setStarting,
  preparingRef,
  optimisticTurn,
  dispatchTurn,
  run,
  message,
  uploadAttachments,
  prepareWorktree,
}: RemoteTurnCreateOptions) {
  const startSession = async (turn: RemoteOptimisticTurn) => {
    const version = bindingVersion.current;
    try {
      const uploaded = await uploadAttachments(turn.attachments);
      if (version !== bindingVersion.current) return;
      const prepared = await prepareWorktree(turn, version);
      if (prepared.status !== "ready") return;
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
      const receipt: CommandReceipt | undefined = await run(
        {
          type: "create",
          commandId: crypto.randomUUID(),
          projectId: project.projectId,
          ...(prepared.cwd !== project.cwd
            ? { worktreeCwd: prepared.cwd }
            : {}),
          ...(prepared.branch ? { autoWorktreeBranch: prepared.branch } : {}),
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
      busy ||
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

  const saveDraft = (text: string, attachments: Attachment[]) =>
    submit(text, attachments, undefined, true);

  const retryFailedTurn = () => {
    if (!starting) return;
    const turn = { ...starting, failed: false };
    setStarting(turn);
    preparingRef.current = true;
    if (!sessionId) void startSession(turn);
    else
      void dispatchTurn(sessionId, turn)
        .then((sent) => {
          if (alive.current) if (!sent) setStarting({ ...turn, failed: true });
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

  return { startSession, submit, saveDraft, retryFailedTurn };
}
