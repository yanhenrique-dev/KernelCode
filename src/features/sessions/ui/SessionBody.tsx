import { useCallback, type RefObject } from "react";
import type {
  ApprovalDecision,
  UserQuestionReply,
} from "../../../integrations/harness";
import { useLocale } from "../../../shared/lib/locale";
import { markLinkedSessionUpdateSeen } from "../../inbox/model/linkedSessionSeen";
import { LinkedWorkItemUpdateNotice } from "../../inbox/ui/LinkedWorkItemUpdateNotice";
import type { RecentProject } from "../../projects/model/recents";
import type { OrchestrationRun } from "../../orchestration/model/orchestration";
import type { Worktree } from "../../source-control/model/worktrees";
import { canCompactHarnessContext } from "../../../integrations/harness";
import type { LaunchedSessionView } from "../../monos/model/monoSpawnedSessions";
import type { MonoLook } from "../../monos/model/mono";
import type { useMonoTranscript } from "../../monos/hooks/useMonoTranscript";
import {
  monoPendingTranscriptBlocks,
  type MessageDelivery,
} from "../../monos/model/monoMessaging";
import { MonoHeader } from "../../monos/ui/MonoHeader";
import { MonoComposer } from "../../monos/ui/MonoComposer";
import { MONO_PAGE_TURNS } from "../data/sessionStore";
import { useTaskListDock } from "../hooks/useTaskListDock";
import { latestTaskList, taskListNeedsDock } from "../model/taskList";
import { useMessageOutline } from "../../settings/model/displayPrefs";
import type { LastTurnRecall } from "../model/editLastTurn";
import type { QuoteRequest } from "../model/quoteDraft";
import {
  setComposerDraft,
  setComposerDraftAttachments,
} from "../model/draftCache";
import { sessionHasOpenWork } from "../model/session";
import type {
  Attachment,
  Block,
  ComposerTurnOptions,
  HarnessId,
  LinkedWorkItem,
  ModelTarget,
  PlanBuildTarget,
  RuntimeMode,
  Session,
  WorkspaceMode,
} from "../model/session";
import type { SessionFolderTarget } from "../model/sessionFolders";
import type { GoalAction } from "../model/goalCommand";
import { AgentTranscript } from "./AgentTranscript";
import { BtwSheet, type BtwConversation } from "./BtwSheet";
import { Composer } from "./Composer";
import { ComposerTaskDock } from "./ComposerTaskDock";
import { ProviderConnectionBanner } from "./ProviderConnectionBanner";
import { DiscussionEmpty } from "./DiscussionEmpty";
import { latestPlanBlockId } from "../model/plan";
import { EmptySession } from "./EmptySession";
import { ShellHistoryScope } from "./useSessionShellHistory";
import { PooledTranscript, type TranscriptPool } from "./TranscriptPool";
import { PromptOutline } from "./PromptOutline";
import { SessionReview } from "./SessionReview";
import {
  TranscriptJumpToBottom,
  type useTranscriptJumpVisibility,
} from "./TranscriptJumpToBottom";
import { TranscriptFind } from "./TranscriptFind";
import {
  MonoComposerControls,
  MonoComposerTools,
  SessionUsageSlots,
} from "./SessionUsageSlots";
import type { useComposerDockMotion } from "./useComposerDockMotion";
import { isAstraModel } from "../model/astraWelcome";
import { isOpus55Model } from "../model/opusWelcome";
import { resolveModel } from "../model/models";

type BodyActions = {
  onFocus: (sessionId: string) => void;
  onCwdChange: (sessionId: string, cwd: string) => void;
  onBranchChange: (sessionId: string) => void;
  onWorktreeChange?: (sessionId: string, tree: Worktree) => Promise<void>;
  onWorkspaceModeChange: (
    sessionId: string,
    mode: WorkspaceMode,
    base?: string,
  ) => void;
  onWorktreeBaseChange: (sessionId: string, base: string) => void;
  onManageWorktrees?: () => void;
  onModelChange: (
    sessionId: string,
    harness: HarnessId,
    model: string,
  ) => void;
  /** Opens Settings on the provider page, from the connection banner. */
  onOpenProviderSettings?: () => void;
  onModelSettingsChange: (
    sessionId: string,
    settings: Record<string, string>,
  ) => void;
  onRuntimeModeChange: (sessionId: string, mode: RuntimeMode) => void;
  onSubmit: (
    sessionId: string,
    text: string,
    attachments: Attachment[],
    options?: ComposerTurnOptions,
  ) => boolean | void;
  onSaveDraft: (
    sessionId: string,
    text: string,
    attachments: Attachment[],
  ) => boolean | void;
  onRemoveDraft: (sessionId: string, draftBlockId: string) => boolean | void;
  onStop: (sessionId: string) => void;
  onCompactContext: (sessionId: string) => boolean;
  onGoalCommand?: (sessionId: string, arg: GoalAction) => void;
  onPlaceSessionInFolder: (
    sessionId: string,
    target: SessionFolderTarget,
  ) => void;
  onDeleteQueuedMessage: (sessionId: string, messageId: string) => void;
  onEditQueuedMessage: (
    sessionId: string,
    messageId: string,
    text: string,
  ) => void;
  onQueuedMessageEditingChange: (
    sessionId: string,
    messageId?: string,
  ) => void;
  onSteerQueuedMessage: (sessionId: string, messageId: string) => void;
  onResumeQueue: (sessionId: string) => void;
  onUsageLimitResume: (sessionId: string) => void;
  onUsageLimitResumeAtReset: (sessionId: string, enabled: boolean) => void;
  onUsageLimitDismiss: (sessionId: string) => void;
  onInboxCardDismiss?: (sessionId: string) => void;
  onLinkedWorkItemUpdateCardDismiss?: (sessionId: string) => void;
  onNoteCardDismiss?: (sessionId: string) => void;
  onOpenArtifact?: (sessionId: string, id: string) => void;
  onOpenLinkedWorkItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onArchiveSession?: (
    sessionId: string,
    archived: boolean,
  ) => Promise<boolean>;
  onDeleteSession?: (sessionId: string) => Promise<boolean>;
  onApproval: (
    sessionId: string,
    requestId: number,
    decision: ApprovalDecision,
  ) => void;
  onQuestionReply: (
    sessionId: string,
    requestId: number,
    reply: UserQuestionReply,
  ) => void;
  onQuestionInteraction?: (sessionId: string, requestId: number) => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (
    path?: string,
    session?: { sessionId: string; cwd: string },
  ) => void;
  onCommitChanges?: (session: { sessionId: string; cwd: string }) => void;
  onShowMonoActivity?: (
    sessionId: string,
    turnId: string,
    blocks: Block[],
  ) => void;
  onOpenMonoSession?: (
    sessionId: string,
    turnId: string,
    blocks: Block[],
    launchedId: string,
  ) => void;
  onOpenPlan: (sessionId: string, blockId: string) => void;
  onBuildPlan: (
    sessionId: string,
    blockId: string,
    target?: PlanBuildTarget,
  ) => void;
  onSecondOpinion?: (
    sessionId: string,
    target: ModelTarget,
    turn: Block[],
  ) => void;
  onHandoff?: (sessionId: string, target: ModelTarget, turn: Block[]) => void;
  onNewTerminal: (sessionId: string) => void;
  onAddToChat: (text: string, mode?: QuoteRequest["mode"]) => void;
  onQuoteConsumed: (handledId: number) => void;
  onModelWelcome: (kind: "astra" | "opus" | null) => void;
  onEditingLastTurnChange: (editing: boolean) => void;
  onJumpToBottomReady: (jump: () => void) => void;
  onRevealReady: (reveal: (blockId: string) => boolean) => void;
  onNavigateReady: (
    navigate: (blockId: string | null, query?: string) => boolean,
  ) => void;
};

export type SessionBodyProps = {
  session: Session;
  layout: {
    visible: boolean;
    focused: boolean;
    composerFocused: boolean;
    composerFocusToken?: number;
    isEmpty: boolean;
    dockComposer: boolean;
    remoteSession: boolean;
    remoteSessionLoading: boolean;
    remoteSessionStarted: boolean;
    managed: boolean;
    showDeckProjectPicker: boolean;
    reviewHidden: boolean;
    editingLastTurn: boolean;
    editLastTurnSupported: boolean;
    monoComposerUsage: boolean;
  };
  transcript: {
    agent?: MonoLook;
    mono: ReturnType<typeof useMonoTranscript>;
    messageDeliveries: ReadonlyMap<string, MessageDelivery>;
    workCwd: string;
    editedPaths?: string[];
    reviewUndoLocked: boolean;
    orchestrationRuns: readonly OrchestrationRun[];
    draftBlock?: Block;
    jumpVisibility: ReturnType<typeof useTranscriptJumpVisibility>;
    scope: RefObject<HTMLDivElement | null>;
    scroller: HTMLDivElement | null;
    setScroller: (scroller: HTMLDivElement | null) => void;
    jumpToBottomRef: RefObject<(() => void) | null>;
    recallLastTurnRef: RefObject<(() => void) | null>;
    navigateBlock: (
      blockId: string | null,
      query?: string,
    ) => Promise<boolean>;
    revealBlock: (blockId: string) => boolean;
    turnRecall: LastTurnRecall | null;
    onSaveNote?: (text: string) => void | Promise<void>;
    onSaveSelectionNote?: (text: string) => void | Promise<void>;
    pool?: TranscriptPool;
    hasChatBackground: boolean;
    activeWorkTurnId?: string;
    launchedSessions?: ReadonlyMap<string, LaunchedSessionView>;
    openSessionId?: string;
  };
  composer: {
    recents: RecentProject[];
    hideProjectPicker?: boolean;
    workspaceSwitchingSessionId?: string;
    remoteFeatures?: { attachments: boolean; plan: boolean; draft: boolean };
    allowedModelHarnesses?: readonly HarnessId[];
    quoteRequest?: QuoteRequest;
    btw: BtwConversation;
    draftRef: RefObject<string | undefined>;
    draftAttachmentsRef: RefObject<Attachment[] | undefined>;
    dockMotion: ReturnType<typeof useComposerDockMotion>;
  };
  actions: BodyActions;
};

export function SessionBody({
  session,
  layout,
  transcript,
  composer,
  actions,
}: SessionBodyProps) {
  const { t } = useLocale();
  const showOutline = useMessageOutline();
  const { agent, mono } = transcript;
  const { btw, dockMotion } = composer;
  const managed = layout.managed;
  const taskList = latestTaskList(session.blocks);
  const taskCardOutside = useTaskListDock({
    blockId: taskList?.blockId,
    scope: transcript.scope.current,
    scroller: transcript.scroller,
  });
  // Only while the turn runs: an idle session keeps its list in the
  // transcript, so a list from a finished turn (or from the harness it was
  // switched away from) cannot pin itself above the composer.
  const showTaskDock =
    !agent &&
    !!taskList &&
    taskCardOutside &&
    taskListNeedsDock(taskList.items, !!session.busy);
  const {
    onFocus,
    onApproval,
    onQuestionReply,
    onOpenPlan,
    onBuildPlan,
  } = actions;
  const focusPane = useCallback(
    () => onFocus(session.id),
    [onFocus, session.id],
  );
  const approve = useCallback(
    (requestId: number, decision: ApprovalDecision) =>
      onApproval(session.id, requestId, decision),
    [onApproval, session.id],
  );
  const replyQuestion = useCallback(
    (requestId: number, reply: UserQuestionReply) =>
      onQuestionReply(session.id, requestId, reply),
    [onQuestionReply, session.id],
  );
  const openPlan = useCallback(
    (blockId: string) => onOpenPlan(session.id, blockId),
    [onOpenPlan, session.id],
  );
  const latestPlanId = latestPlanBlockId(session.blocks);
  const buildPlan = useCallback(
    (blockId: string, target?: PlanBuildTarget) =>
      onBuildPlan(session.id, blockId, target),
    [onBuildPlan, session.id],
  );

  const chooseModel = (harness: HarnessId, model: string) => {
    actions.onModelChange(session.id, harness, model);
    const selected = resolveModel(harness, model);
    // A new key restarts the animation and its cleanup timer on every pick.
    const kind = isAstraModel(selected)
      ? "astra"
      : isOpus55Model(selected)
        ? "opus"
        : null;
    actions.onModelWelcome(kind);
  };

  const composerNode = (
    <Composer
      key={session.id}
      disabled={composer.workspaceSwitchingSessionId === session.id}
      remoteSession={layout.remoteSession}
      remoteFeatures={composer.remoteFeatures}
      allowedModelHarnesses={composer.allowedModelHarnesses}
      enabled={layout.visible}
      focused={layout.focused && layout.composerFocused && !btw.open}
      focusToken={layout.composerFocusToken}
      hotkeys={layout.focused && !btw.open}
      shell={!layout.dockComposer}
      harness={session.harness}
      planAdjustToken={session.planAdjustToken}
      model={session.model}
      modelSettings={session.modelSettings}
      runtimeMode={session.runtimeMode}
      cwd={session.cwd}
      executionCwd={transcript.workCwd}
      sessionId={session.id}
      compactSupported={canCompactHarnessContext(session.harness)}
      recents={composer.recents}
      hideProjectPicker={
        !!session.inboxAsk ||
        (composer.hideProjectPicker ? !layout.showDeckProjectPicker : false)
      }
      hideBranchPicker={!!session.inboxAsk || managed}
      hideTopBar={!!session.inboxAsk}
      context={session.context}
      compacting={session.compacting}
      quoteRequest={composer.quoteRequest}
      initialDraft={
        composer.draftRef.current ??
        (session.inboxCard || session.noteCard || session.handoffCard
          ? undefined
          : session.composerSeed)
      }
      initialAttachments={composer.draftAttachmentsRef.current}
      onDraftChange={(text) => {
        composer.draftRef.current = text;
        setComposerDraft(session.id, text);
      }}
      onDraftAttachmentsChange={(files) => {
        composer.draftAttachmentsRef.current = files;
        setComposerDraftAttachments(session.id, files);
      }}
      inboxCard={session.inboxCard}
      noteCard={session.noteCard}
      handoffCard={session.handoffCard}
      question={session.pendingQuestion}
      onQuoteRequestConsumed={actions.onQuoteConsumed}
      onInboxCardDismiss={() => actions.onInboxCardDismiss?.(session.id)}
      onNoteCardDismiss={() => actions.onNoteCardDismiss?.(session.id)}
      onQuestionReply={replyQuestion}
      onQuestionInteraction={(id) =>
        actions.onQuestionInteraction?.(session.id, id)
      }
      onFocus={() => actions.onFocus(session.id)}
      onCwdChange={(cwd) => actions.onCwdChange(session.id, cwd)}
      onBranchChange={() => actions.onBranchChange(session.id)}
      onWorktreeChange={
        actions.onWorktreeChange
          ? (tree) => actions.onWorktreeChange!(session.id, tree)
          : undefined
      }
      draftWorkspace={
        !session.inboxAsk &&
        !session.worktreeRemoved &&
        !managed &&
        (layout.remoteSession
          ? !layout.remoteSessionStarted
          : (layout.isEmpty || !!session.workspaceMode) && !session.worktreeCwd)
      }
      workspaceMode={session.workspaceMode}
      worktreeBase={session.worktreeBase}
      onWorkspaceModeChange={(mode, base) =>
        actions.onWorkspaceModeChange(session.id, mode, base)
      }
      onWorktreeBaseChange={(base) =>
        actions.onWorktreeBaseChange(session.id, base)
      }
      worktreeRemoved={session.worktreeRemoved}
      onManageWorktrees={actions.onManageWorktrees}
      onNewTerminal={() => actions.onNewTerminal(session.id)}
      onModelChange={chooseModel}
      onModelSettingsChange={(settings) =>
        actions.onModelSettingsChange(session.id, settings)
      }
      onRuntimeModeChange={(mode) =>
        actions.onRuntimeModeChange(session.id, mode)
      }
      canSaveDraft={
        (!layout.remoteSession || !!composer.remoteFeatures?.draft) &&
        !session.busy &&
        !transcript.draftBlock &&
        !session.inboxAsk &&
        !session.inboxCard &&
        !session.noteCard &&
        !session.handoffCard
      }
      onSaveDraft={(text, attachments) =>
        actions.onSaveDraft(session.id, text, attachments)
      }
      onSubmit={(text, attachments, options) => {
        if (!layout.dockComposer) dockMotion.captureLaunch();
        return actions.onSubmit(session.id, text, attachments, options);
      }}
      onBtwCommand={btw.openWith}
      onStop={() => actions.onStop(session.id)}
      onCompactContext={() => actions.onCompactContext(session.id)}
      onGoalAction={(action) => actions.onGoalCommand?.(session.id, action)}
      onPlaceInFolder={(target) =>
        actions.onPlaceSessionInFolder(session.id, target)
      }
      queuedMessages={session.queuedMessages}
      queueStatus={session.queueStatus}
      onDeleteQueuedMessage={(messageId) =>
        actions.onDeleteQueuedMessage(session.id, messageId)
      }
      onEditQueuedMessage={(messageId, text) =>
        actions.onEditQueuedMessage(session.id, messageId, text)
      }
      onQueuedMessageEditingChange={(messageId) =>
        actions.onQueuedMessageEditingChange(session.id, messageId)
      }
      onSteerQueuedMessage={(messageId) =>
        actions.onSteerQueuedMessage(session.id, messageId)
      }
      onResumeQueue={() => actions.onResumeQueue(session.id)}
      usageLimit={session.usageLimit}
      onUsageLimitResume={() => actions.onUsageLimitResume(session.id)}
      onUsageLimitResumeAtReset={(enabled) =>
        actions.onUsageLimitResumeAtReset(session.id, enabled)
      }
      onUsageLimitDismiss={() => actions.onUsageLimitDismiss(session.id)}
      onOpenFile={actions.onOpenFile}
      busy={!!session.busy}
      editLastTurnSupported={layout.editLastTurnSupported}
      lastTurnRecall={transcript.turnRecall}
      onRecallLastTurnReady={(recall) => {
        transcript.recallLastTurnRef.current = recall;
      }}
      onEditingLastTurnChange={actions.onEditingLastTurnChange}
    />
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          ref={transcript.scope}
          className={`relative min-h-0 flex-1${
            layout.dockComposer && !agent ? " transcript-composer-fade" : ""
          }`}
        >
          {layout.visible && layout.focused && !session.inboxAsk ? (
            <LinkedWorkItemUpdateNotice
              sessionId={session.id}
              card={session.linkedWorkItemUpdateCard}
              onAcknowledge={() => {
                const updatedAt = session.linkedWorkItemUpdateCard?.updatedAt;
                if (updatedAt != null) {
                  markLinkedSessionUpdateSeen(session.id, updatedAt);
                }
              }}
              onDismiss={() =>
                actions.onLinkedWorkItemUpdateCardDismiss?.(session.id)
              }
              onOpenDiscussion={() => {
                if (session.linkedWorkItem) {
                  actions.onOpenLinkedWorkItem?.(
                    session.linkedWorkItem,
                    session.id,
                  );
                }
              }}
              onAddToChat={(text) => actions.onAddToChat(text, "plain")}
              onArchiveSession={
                actions.onArchiveSession
                  ? () => actions.onArchiveSession!(session.id, true)
                  : undefined
              }
              onDeleteSession={
                actions.onDeleteSession
                  ? () => actions.onDeleteSession!(session.id)
                  : undefined
              }
            />
          ) : null}
          {layout.remoteSessionLoading ? null : layout.isEmpty ? (
            agent ? (
              <div className="scrollbar-none h-full min-h-0 overflow-y-auto">
                <MonoHeader agent={agent} greeting />
              </div>
            ) : session.inboxAsk ? (
              <div className="scrollbar-none h-full min-h-0 overflow-y-auto">
                <DiscussionEmpty message={t("discussion.empty.hint")} />
              </div>
            ) : (
              <EmptySession
                cwd={session.cwd}
                hasChatBackground={transcript.hasChatBackground}
                composer={
                  layout.dockComposer ? undefined : (
                    <div
                      ref={dockMotion.centeredRef}
                      data-session-composer
                    >
                      <ProviderConnectionBanner
                        harness={session.harness}
                        onOpenSettings={actions.onOpenProviderSettings}
                      />
                      {composerNode}
                    </div>
                  )
                }
              />
            )
          ) : (
            <>
              <ShellHistoryScope.Provider
                value={
                  session.harness === "opencode" && session.providerSessionId
                    ? {
                        cwd: session.cwd,
                        providerSessionId: session.providerSessionId,
                        busy: !!session.busy,
                      }
                    : null
                }
              >
              <PooledTranscript
                pool={transcript.pool}
                sessionId={session.id}
                onMouseDown={focusPane}
              >
                <AgentTranscript
                  blocks={
                    agent && !mono.viewingOlderPage
                      ? monoPendingTranscriptBlocks(session, mono.blocks)
                      : mono.blocks
                  }
                  sessionId={layout.remoteSession ? undefined : session.id}
                  historicalBlockIds={mono.historicalBlockIds}
                  initialTurns={agent ? MONO_PAGE_TURNS : undefined}
                  pageSize={agent ? MONO_PAGE_TURNS : undefined}
                  hasEarlier={mono.hasEarlier}
                  loadEarlierOnScroll={!!agent}
                  onLoadEarlier={agent ? mono.loadEarlier : undefined}
                  onReturnToLatest={
                    mono.viewingOlderPage ? mono.latest : undefined
                  }
                  busy={!!session.busy && !mono.viewingOlderPage}
                  sessionBusy={!!session.busy}
                  visible={layout.visible}
                  cwd={transcript.workCwd}
                  agentName={agent?.name}
                  onOpenArtifact={
                    actions.onOpenArtifact
                      ? (id) => actions.onOpenArtifact?.(session.id, id)
                      : undefined
                  }
                  agentMascot={agent}
                  bottomAligned={!!agent}
                  inlineWork={!!agent}
                  messageDeliveries={
                    agent ? transcript.messageDeliveries : undefined
                  }
                  onRetryMessage={
                    agent ? () => actions.onResumeQueue(session.id) : undefined
                  }
                  onShowWork={
                    agent && actions.onShowMonoActivity
                      ? (turnId, blocks) =>
                          actions.onShowMonoActivity?.(
                            session.id,
                            turnId,
                            blocks,
                          )
                      : undefined
                  }
                  activeWorkTurnId={transcript.activeWorkTurnId}
                  onOpenSession={
                    agent && actions.onOpenMonoSession
                      ? (turnId, blocks, launchedId) =>
                          actions.onOpenMonoSession?.(
                            session.id,
                            turnId,
                            blocks,
                            launchedId,
                          )
                      : undefined
                  }
                  launchedSessions={transcript.launchedSessions}
                  openSessionId={transcript.openSessionId}
                  // A Mono's turn keeps copy, save as note and the time.
                  daySeparators={!!agent}
                  hideTurnMetrics={!!agent}
                  harness={session.harness}
                  model={session.model}
                  modelSettings={session.modelSettings}
                  pendingQuestion={!!session.pendingQuestion}
                  backgroundTasks={session.backgroundTasks}
                  onApproval={session.worktreeRemoved ? undefined : approve}
                  onAddToChat={actions.onAddToChat}
                  onSaveNote={transcript.onSaveNote}
                  onSendDraft={
                    transcript.draftBlock
                      ? (block) =>
                          actions.onSubmit(
                            session.id,
                            block.text,
                            block.attachments ?? [],
                            {
                              draftBlockId: block.id,
                              ...(block.appRequestId
                                ? { appRequestId: block.appRequestId }
                                : {}),
                            },
                          )
                      : undefined
                  }
                  onRemoveDraft={
                    transcript.draftBlock
                      ? (block) =>
                          actions.onRemoveDraft(session.id, block.id)
                      : undefined
                  }
                  onSaveSelectionNote={transcript.onSaveSelectionNote}
                  onOpenFile={actions.onOpenFile}
                  onOpenDiff={actions.onOpenDiff}
                  onOpenPlan={openPlan}
                  latestPlanId={latestPlanId}
                  latestTaskBlockId={taskList?.blockId}
                  onBuildPlan={
                    session.worktreeRemoved ? undefined : buildPlan
                  }
                  planBuildTargets={!layout.remoteSession}
                  onSecondOpinion={
                    !agent &&
                    !session.inboxAsk &&
                    !session.worktreeRemoved &&
                    actions.onSecondOpinion
                      ? (target, turn) =>
                          actions.onSecondOpinion?.(
                            session.id,
                            target,
                            turn,
                          )
                      : undefined
                  }
                  onHandoff={
                    !agent &&
                    !session.inboxAsk &&
                    !session.worktreeRemoved &&
                    actions.onHandoff
                      ? (target, turn) =>
                          actions.onHandoff?.(session.id, target, turn)
                      : undefined
                  }
                  onJumpToBottomChange={transcript.jumpVisibility.setVisible}
                  onJumpToBottomReady={actions.onJumpToBottomReady}
                  onRevealReady={actions.onRevealReady}
                  onNavigateReady={actions.onNavigateReady}
                  onScrollerChange={transcript.setScroller}
                  editingLastTurn={layout.editingLastTurn}
                  onEditLastTurn={
                    layout.editLastTurnSupported &&
                    !mono.viewingOlderPage
                      ? () => {
                          actions.onFocus(session.id);
                          transcript.recallLastTurnRef.current?.();
                        }
                      : undefined
                  }
                  latestTurnAccessory={
                    layout.reviewHidden || agent ? undefined : (
                      <SessionReview
                        sessionId={session.id}
                        editedPaths={transcript.editedPaths}
                        cwd={transcript.workCwd}
                        enabled={layout.visible}
                        busy={sessionHasOpenWork(session)}
                        undoLocked={
                          transcript.reviewUndoLocked ||
                          transcript.orchestrationRuns.some(
                            (run) =>
                              (run.status === "active" ||
                                run.status === "paused") &&
                              (run.leadId === session.id ||
                                run.tasks.some(
                                  (task) => task.sessionId === session.id,
                                )),
                          )
                        }
                        onOpenDiff={actions.onOpenDiff}
                        onCommit={actions.onCommitChanges}
                      />
                    )
                  }
                />
              </PooledTranscript>
              </ShellHistoryScope.Provider>
              {!session.inboxAsk ? (
                <TranscriptFind
                  blocks={session.blocks}
                  visible={layout.visible}
                  focused={layout.focused}
                  onNavigate={transcript.navigateBlock}
                  onSearch={mono.search}
                  side={
                    session.linkedWorkItemUpdateCard &&
                    session.linkedWorkItemUpdateCard.status !== "loading"
                      ? "left"
                      : "right"
                  }
                />
              ) : null}
              {/* One mark per message would crowd a Mono's endless chat. */}
              {agent || !showOutline ? null : (
                <PromptOutline
                  blocks={session.blocks}
                  scope={transcript.scope}
                  scroller={transcript.scroller}
                  visible={layout.visible}
                  revealBlock={transcript.revealBlock}
                />
              )}
              <TranscriptJumpToBottom
                visibility={transcript.jumpVisibility}
                onJump={() => {
                  if (mono.viewingOlderPage) {
                    mono.latest();
                    requestAnimationFrame(() =>
                      transcript.jumpToBottomRef.current?.(),
                    );
                  } else transcript.jumpToBottomRef.current?.();
                }}
              />
            </>
          )}
        </div>
        {layout.dockComposer ? (
          <div
            ref={dockMotion.dockedRef}
            data-session-composer
            inert={btw.open}
            className="mx-auto w-full max-w-4xl shrink-0"
          >
            {agent ? (
              <>
                <SessionUsageSlots session={session} actions={actions} />
                <MonoComposer
                  key={session.id}
                  sessionId={session.id}
                  name={agent.name}
                  enabled={layout.visible}
                  quoteRequest={composer.quoteRequest}
                  onQuoteRequestConsumed={actions.onQuoteConsumed}
                  onDraftChange={(text) => {
                    composer.draftRef.current = text;
                  }}
                  focusToken={
                    layout.focused && layout.composerFocused
                      ? layout.composerFocusToken
                      : undefined
                  }
                  onFocus={() => actions.onFocus(session.id)}
                  onSubmit={(text, attachments) =>
                    actions.onSubmit(session.id, text, attachments)
                  }
                  // The plan's usage, as the session footer shows it,
                  // which a Mono in full view covers. Its account moves
                  // with the usage-limit notice, not here. A narrow chat
                  // drops it first, then shows the model controls as icons.
                  tools={
                    layout.monoComposerUsage ? (
                      <MonoComposerTools session={session} />
                    ) : undefined
                  }
                  controls={
                    <MonoComposerControls
                      session={session}
                      layout={{
                        isEmpty: layout.isEmpty,
                        workCwd: transcript.workCwd,
                        allowedModelHarnesses: composer.allowedModelHarnesses,
                        hotkeys: layout.focused && !btw.open,
                      }}
                      actions={actions}
                    />
                  }
                />
              </>
            ) : (
              <>
                <ProviderConnectionBanner
                  harness={session.harness}
                  onOpenSettings={actions.onOpenProviderSettings}
                />
                {showTaskDock && taskList ? (
                  <ComposerTaskDock
                    items={taskList.items}
                    explanation={taskList.explanation}
                    inset={layout.dockComposer}
                  />
                ) : null}
                {composerNode}
              </>
            )}
          </div>
        ) : null}
        <BtwSheet
          btw={btw}
          cwd={transcript.workCwd}
          visible={layout.visible}
          origin={() =>
            dockMotion.dockedRef.current?.querySelector<HTMLElement>(
              "[data-composer-box]",
            ) ?? null
          }
          onSaveNote={transcript.onSaveNote}
          onOpenFile={actions.onOpenFile}
          onOpenDiff={actions.onOpenDiff}
        />
      </div>
    </div>
  );
}
