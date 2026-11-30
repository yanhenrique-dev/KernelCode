import { useEffect, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { SessionPaneProps } from "../../sessions/ui/SessionPane";
import type {
  Attachment,
  ComposerTurnOptions,
  Session,
  WorkspaceMode,
} from "../../sessions/model/session";
import { useProjectBranchesState } from "../../source-control/hooks/useProjectBranches";
import { notifyGitChanged } from "../../../platform/tauri/fs";
import {
  carryModelSettings,
  sameModelSettings,
} from "../model/remoteModels";
import {
  isRemoteProvider,
  type HostCommand,
  type HostDescriptor,
  type HostModelCatalog,
  type RemoteMachine,
  type RemoteProvider,
} from "../model/protocol";
import {
  parseRemotePath,
  remotePath,
  type RemoteProject,
} from "../model/remoteProjects";
import {
  projectRemoteSession,
  type RemoteCommandRunner,
  type RemoteConfiguration,
  type RemoteSessionActivity,
  type RemoteSessionNoticeState,
  type RemoteSessionOverrides,
  type RemoteStartingTurn,
  type RemoteUnseenSend,
} from "../model/remoteSessionProjection";
import { registerRemoteSessionActions } from "../model/remoteSessionActions";
import { rememberRemotePendingWorktree } from "../data/remoteConnectionBridge";
import type { ModelSource } from "../../sessions/ui/modelSource";
import type { RemoteDiscardResult } from "./useRemoteSessionBinding";

type RemoteSessionActionsOptions = {
  shell: Session;
  machine: RemoteMachine;
  project: RemoteProject;
  hostSession: Session | undefined;
  sessionId: string | undefined;
  executionCwd: string;
  activity: RemoteSessionActivity;
  busy: boolean;
  online: boolean;
  descriptor: HostDescriptor | undefined;
  providers: readonly RemoteProvider[];
  catalog: HostModelCatalog | undefined;
  catalogError: string;
  error: string;
  configuration: RemoteConfiguration;
  sending: boolean;
  pending: HostCommand | undefined;
  starting: RemoteStartingTurn | undefined;
  unseenSend: RemoteUnseenSend | undefined;
  draftWorkspaceMode: WorkspaceMode;
  draftWorktreeBase: string;
  setError: (message: string) => void;
  refreshCatalog: () => void;
  retryPending: () => Promise<void>;
  retryFailedTurn: () => void;
  submit: (
    text: string,
    attachments?: Attachment[],
    options?: ComposerTurnOptions,
    asDraft?: boolean,
    planBlockId?: string,
  ) => boolean;
  saveDraft: (text: string, attachments: Attachment[]) => boolean;
  compact: () => boolean;
  stop: () => void;
  approve: (
    requestId: number,
    decision: Parameters<SessionPaneProps["onApproval"]>[2],
  ) => void;
  answer: (
    requestId: number,
    reply: Parameters<SessionPaneProps["onQuestionReply"]>[2],
  ) => void;
  run: RemoteCommandRunner;
  discardSession: (id: string) => Promise<RemoteDiscardResult>;
  setSelectedCwd: (path: string) => void;
  setDraftWorkspaceMode: (mode: WorkspaceMode) => void;
  setDraftWorktreeBase: (base: string) => void;
  modelSource: ModelSource;
  updateConfiguration: (
    update: (current: RemoteConfiguration) => RemoteConfiguration,
  ) => void;
  onOpenFile: SessionPaneProps["onOpenFile"];
  onOpenDiff: SessionPaneProps["onOpenDiff"];
  onOpenPlan: SessionPaneProps["onOpenPlan"];
  alive: { current: boolean };
};

const noop = () => {};

/** Everything SessionPane sees for a host conversation: the projected session,
 * the overrides that route its actions to the host, and the notice bar. */
export function useRemoteSessionActions({
  shell,
  machine,
  project,
  hostSession,
  sessionId,
  executionCwd,
  activity,
  busy,
  online,
  descriptor,
  providers,
  catalog,
  catalogError,
  error,
  configuration,
  sending,
  pending,
  starting,
  unseenSend,
  draftWorkspaceMode,
  draftWorktreeBase,
  setError,
  refreshCatalog,
  retryPending,
  retryFailedTurn,
  submit,
  saveDraft,
  compact,
  stop,
  approve,
  answer,
  run,
  discardSession,
  setSelectedCwd,
  setDraftWorkspaceMode,
  setDraftWorktreeBase,
  modelSource,
  updateConfiguration,
  onOpenFile,
  onOpenDiff,
  onOpenPlan,
  alive,
}: RemoteSessionActionsOptions) {
  const { t } = useLocale();
  const [removingDraft, setRemovingDraft] = useState<string>();
  const { branches } = useProjectBranchesState(
    remotePath(machine.environmentId, executionCwd),
    online,
  );

  // A draft being removed leaves the transcript at once, as it does locally,
  // and returns if the host turns the removal down.
  useEffect(() => {
    if (
      removingDraft &&
      !hostSession?.blocks.some((block) => block.id === removingDraft)
    )
      setRemovingDraft(undefined);
  }, [hostSession, removingDraft]);

  const { session } = projectRemoteSession({
    shell,
    hostSession,
    environmentId: machine.environmentId,
    projectCwd: project.cwd,
    executionCwd,
    branch: branches?.current ?? undefined,
    configuration,
    draftWorkspaceMode,
    draftWorktreeBase,
    busy,
    activity,
    removingDraft,
    pending,
    starting,
    unseenSend,
  });

  const hostFilePath = (path: string) => {
    const existing = parseRemotePath(path);
    if (existing) return path;
    const absolute =
      path.startsWith("/") ||
      path.startsWith("\\\\") ||
      /^[A-Za-z]:[\\/]/.test(path)
        ? path
        : `${executionCwd.replace(/[\\/]+$/, "")}/${path.replace(/^\.\//, "")}`;
    return remotePath(machine.environmentId, absolute);
  };

  const selectWorktree = async (tree: { path: string }) => {
    const parsed = parseRemotePath(tree.path);
    if (!parsed || parsed.environmentId !== machine.environmentId)
      throw new Error(t("conn.err_wrong_worktree"));
    if (sessionId) throw new Error(t("conn.err_worktree_fixed"));
    if (parsed.hostPath === executionCwd) return;
    rememberRemotePendingWorktree(shell.id, parsed.hostPath);
    setSelectedCwd(parsed.hostPath);
  };

  const buildPlan = (
    blockId: string,
    target?: Parameters<SessionPaneProps["onBuildPlan"]>[2],
  ) => {
    const block = hostSession?.blocks.find(
      (entry) => entry.id === blockId && entry.role === "plan",
    );
    if (!block || !block.text.trim() || block.streaming || busy) return;
    if (
      target &&
      (target.harness !== configuration.harness ||
        target.model !== configuration.model ||
        !sameModelSettings(target.modelSettings, configuration.settings))
    ) {
      setError(t("conn.err_select_model"));
      return;
    }
    submit(
      `Build the approved plan:\n\n${block.text}`,
      [],
      { intent: "build" },
      false,
      blockId,
    );
  };

  const removeDraft = (draftBlockId: string) => {
    if (
      !hostSession ||
      busy ||
      pending ||
      !online ||
      removingDraft
    )
      return false;
    setRemovingDraft(draftBlockId);
    if (hostSession.blocks.every((block) => block.id === draftBlockId))
      void discardSession(hostSession.id).then((result) => {
        if (result.status === "failed") {
          setError(result.error);
          setRemovingDraft(undefined);
        }
      });
    else
      void run({
        type: "removeDraft",
        commandId: crypto.randomUUID(),
        sessionId: hostSession.id,
        draftBlockId,
      }).then((receipt) => {
        if (!receipt && alive.current) setRemovingDraft(undefined);
      });
    return true;
  };

  const catalogProblem =
    catalog?.errors[configuration.harness] ?? catalogError;
  const notice: RemoteSessionNoticeState | undefined =
    pending && !sending
      ? {
          text: t("conn.pending_notice"),
          detail: error,
          alert: !!error,
          action: { label: t("queue.retry"), run: () => void retryPending() },
        }
      : starting?.failed
        ? {
            text: starting.draft
              ? t("conn.send_failed_draft", { name: machine.name })
              : t("conn.send_failed", { name: machine.name }),
            detail: error,
            alert: !!error,
            action: {
              label: t("shell.delete_provider.retry"),
              run: retryFailedTurn,
            },
          }
        : error
          ? {
              text: error,
              alert: true,
              action: {
                label: t("notice.dismiss"),
                run: () => setError(""),
              },
            }
          : catalogProblem
            ? {
                text: t("conn.models_failed", { name: machine.name }),
                detail: catalogProblem,
                alert: !!error,
                action: { label: t("queue.retry"), run: refreshCatalog },
              }
            : undefined;

  const overrides: RemoteSessionOverrides = {
    session,
    remoteSession: true,
    remoteFeatures: {
      attachments: !!descriptor?.capabilities.includes("attachments.upload"),
      plan: !!descriptor?.capabilities.includes("sessions.plan"),
      draft: !!descriptor?.capabilities.includes("sessions.draft"),
    },
    remoteSessionLoading: !!sessionId && !hostSession && !session.blocks.length,
    remoteSessionStarted: !!sessionId,
    allowedModelHarnesses: hostSession
      ? [hostSession.harness]
      : providers.length
        ? providers
        : (["opencode"] as const),
    onSubmit: (_, text, attachments, options) =>
      submit(text, attachments, options),
    onStop: stop,
    onApproval: (_, requestId, decision) => approve(requestId, decision),
    onQuestionReply: (_, requestId, reply) => answer(requestId, reply),
    onCompactContext: compact,
    onModelChange: (_, harness, model) => {
      if (!isRemoteProvider(harness)) return;
      updateConfiguration((current) => ({
        ...current,
        harness,
        model,
        settings: carryModelSettings(
          modelSource.resolve(harness, model).settings ?? [],
          current.settings,
        ),
      }));
    },
    onModelSettingsChange: (_, settings) =>
      updateConfiguration((current) => ({ ...current, settings })),
    onRuntimeModeChange: (_, mode) =>
      updateConfiguration((current) => ({ ...current, mode })),
    onOpenFile: (path) => onOpenFile(hostFilePath(path)),
    onOpenDiff: (path) => onOpenDiff(path ? hostFilePath(path) : undefined),
    // This computer's features do not apply to a host session.
    onCwdChange: noop,
    onBranchChange: () => {
      notifyGitChanged();
    },
    onWorktreeChange: (_, tree) => selectWorktree(tree),
    onWorkspaceModeChange: (_, mode, base) => {
      setDraftWorkspaceMode(mode);
      if (base) setDraftWorktreeBase(base);
    },
    onWorktreeBaseChange: (_, base) => setDraftWorktreeBase(base),
    onManageWorktrees: undefined,
    onSaveDraft: (_, text, attachments) => saveDraft(text, attachments),
    onRemoveDraft: (_, draftBlockId) => removeDraft(draftBlockId),
    onPlaceSessionInFolder: noop,
    onDeleteQueuedMessage: noop,
    onEditQueuedMessage: noop,
    onQueuedMessageEditingChange: noop,
    onSteerQueuedMessage: noop,
    onResumeQueue: noop,
    onUsageLimitResume: noop,
    onUsageLimitResumeAtReset: noop,
    onUsageLimitDismiss: noop,
    onOpenPlan: (_, blockId) => onOpenPlan(shell.id, blockId),
    onBuildPlan: (_, blockId, target) => buildPlan(blockId, target),
    onSecondOpinion: undefined,
    onHandoff: undefined,
    onBtwSubmit: undefined,
    onBtwRetry: undefined,
    onBtwDelete: undefined,
    onBtwModelChange: undefined,
    onNewTerminal: noop,
    onArchiveSession: undefined,
    onDeleteSession: undefined,
    reviewUndoLocked: true,
  };

  useEffect(
    () =>
      registerRemoteSessionActions(shell.id, {
        buildPlan,
        submit: (text, attachments, options) =>
          submit(text, attachments, options),
        saveDraft,
        stop,
        compact,
        approve,
        answer,
      }),
    [shell.id, buildPlan, saveDraft, stop, compact, approve, answer],
  );

  return {
    overrides,
    notice,
    resetForHistory: () => setRemovingDraft(undefined),
  };
}
