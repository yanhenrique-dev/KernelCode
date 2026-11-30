import type { ComponentProps } from "react";

import {
  canCompactHarnessContext,
  type UserQuestionReply,
} from "../../../integrations/harness";
import {
  setComposerDraft,
  setComposerDraftAttachments,
} from "../model/draftCache";
import type { HarnessId } from "../model/session";
import { Composer } from "./Composer";
import type {
  SessionBodyActions,
  SessionBodyComposer,
  SessionBodyLayout,
  SessionBodyProps,
  SessionBodyTranscript,
} from "./sessionBodyProps";

type ComposerProps = ComponentProps<typeof Composer>;

type Input = {
  session: SessionBodyProps["session"];
  layout: SessionBodyLayout;
  transcript: SessionBodyTranscript;
  composer: SessionBodyComposer;
  actions: SessionBodyActions;
  chooseModel: (harness: HarnessId, model: string) => void;
  replyQuestion: (requestId: number, reply: UserQuestionReply) => void;
};

/** Maps the session pane's state onto the composer's public props. */
export function sessionComposerProps({
  session,
  layout,
  transcript,
  composer,
  actions,
  chooseModel,
  replyQuestion,
}: Input): ComposerProps {
  return {
    disabled: composer.workspaceSwitchingSessionId === session.id,
    remoteSession: layout.remoteSession,
    remoteFeatures: composer.remoteFeatures,
    allowedModelHarnesses: composer.allowedModelHarnesses,
    enabled: layout.visible,
    focused: layout.focused && layout.composerFocused && !composer.btw.open,
    focusToken: layout.composerFocusToken,
    hotkeys: layout.focused && !composer.btw.open,
    shell: !layout.dockComposer,
    harness: session.harness,
    planAdjustToken: session.planAdjustToken,
    model: session.model,
    modelSettings: session.modelSettings,
    runtimeMode: session.runtimeMode,
    cwd: session.cwd,
    executionCwd: transcript.workCwd,
    sessionId: session.id,
    compactSupported: canCompactHarnessContext(session.harness),
    recents: composer.recents,
    hideProjectPicker:
      !!session.inboxAsk ||
      (composer.hideProjectPicker ? !layout.showDeckProjectPicker : false),
    hideBranchPicker: !!session.inboxAsk || layout.managed,
    hideTopBar: !!session.inboxAsk,
    context: session.context,
    compacting: session.compacting,
    quoteRequest: composer.quoteRequest,
    initialDraft:
      composer.draftRef.current ??
      (session.inboxCard || session.noteCard || session.handoffCard
        ? undefined
        : session.composerSeed),
    initialAttachments: composer.draftAttachmentsRef.current,
    onDraftChange: (text) => {
      composer.draftRef.current = text;
      setComposerDraft(session.id, text);
    },
    onDraftAttachmentsChange: (files) => {
      composer.draftAttachmentsRef.current = files;
      setComposerDraftAttachments(session.id, files);
    },
    inboxCard: session.inboxCard,
    noteCard: session.noteCard,
    handoffCard: session.handoffCard,
    question: session.pendingQuestion,
    onQuoteRequestConsumed: actions.onQuoteConsumed,
    onInboxCardDismiss: () => actions.onInboxCardDismiss?.(session.id),
    onNoteCardDismiss: () => actions.onNoteCardDismiss?.(session.id),
    onQuestionReply: replyQuestion,
    onQuestionInteraction: (id) =>
      actions.onQuestionInteraction?.(session.id, id),
    onFocus: () => actions.onFocus(session.id),
    onCwdChange: (cwd) => actions.onCwdChange(session.id, cwd),
    onBranchChange: () => actions.onBranchChange(session.id),
    onWorktreeChange: actions.onWorktreeChange
      ? (tree) => actions.onWorktreeChange!(session.id, tree)
      : undefined,
    draftWorkspace:
      !session.inboxAsk &&
      !session.worktreeRemoved &&
      !layout.managed &&
      (layout.remoteSession
        ? !layout.remoteSessionStarted
        : (layout.isEmpty || !!session.workspaceMode) && !session.worktreeCwd),
    workspaceMode: session.workspaceMode,
    worktreeBase: session.worktreeBase,
    onWorkspaceModeChange: (mode, base) =>
      actions.onWorkspaceModeChange(session.id, mode, base),
    onWorktreeBaseChange: (base) =>
      actions.onWorktreeBaseChange(session.id, base),
    worktreeRemoved: session.worktreeRemoved,
    onManageWorktrees: actions.onManageWorktrees,
    onNewTerminal: () => actions.onNewTerminal(session.id),
    onModelChange: chooseModel,
    onModelSettingsChange: (settings) =>
      actions.onModelSettingsChange(session.id, settings),
    onRuntimeModeChange: (mode) =>
      actions.onRuntimeModeChange(session.id, mode),
    canSaveDraft:
      (!layout.remoteSession || !!composer.remoteFeatures?.draft) &&
      !session.busy &&
      !transcript.draftBlock &&
      !session.inboxAsk &&
      !session.inboxCard &&
      !session.noteCard &&
      !session.handoffCard,
    onSaveDraft: (text, attachments) =>
      actions.onSaveDraft(session.id, text, attachments),
    onSubmit: (text, attachments, options) => {
      if (!layout.dockComposer) composer.dockMotion.captureLaunch();
      return actions.onSubmit(session.id, text, attachments, options);
    },
    onBtwCommand: composer.btw.openWith,
    onStop: () => actions.onStop(session.id),
    onCompactContext: () => actions.onCompactContext(session.id),
    onGoalAction: (action) => actions.onGoalCommand?.(session.id, action),
    onPlaceInFolder: (target) =>
      actions.onPlaceSessionInFolder(session.id, target),
    queuedMessages: session.queuedMessages,
    queueStatus: session.queueStatus,
    onDeleteQueuedMessage: (messageId) =>
      actions.onDeleteQueuedMessage(session.id, messageId),
    onEditQueuedMessage: (messageId, text) =>
      actions.onEditQueuedMessage(session.id, messageId, text),
    onQueuedMessageEditingChange: (messageId) =>
      actions.onQueuedMessageEditingChange(session.id, messageId),
    onSteerQueuedMessage: (messageId) =>
      actions.onSteerQueuedMessage(session.id, messageId),
    onResumeQueue: () => actions.onResumeQueue(session.id),
    usageLimit: session.usageLimit,
    onUsageLimitResume: () => actions.onUsageLimitResume(session.id),
    onUsageLimitResumeAtReset: (enabled) =>
      actions.onUsageLimitResumeAtReset(session.id, enabled),
    onUsageLimitDismiss: () => actions.onUsageLimitDismiss(session.id),
    onOpenFile: actions.onOpenFile,
    busy: !!session.busy,
    editLastTurnSupported: layout.editLastTurnSupported,
    lastTurnRecall: transcript.turnRecall,
    onRecallLastTurnReady: (recall) => {
      transcript.recallLastTurnRef.current = recall;
    },
    onEditingLastTurnChange: actions.onEditingLastTurnChange,
  };
}
