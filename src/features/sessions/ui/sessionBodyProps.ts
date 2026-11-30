import type { RefObject } from "react";

import type {
  ApprovalDecision,
  UserQuestionReply,
} from "../../../integrations/harness";
import type { LaunchedSessionView } from "../../monos/model/monoSpawnedSessions";
import type { MonoLook } from "../../monos/model/mono";
import type { useMonoTranscript } from "../../monos/hooks/useMonoTranscript";
import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { OrchestrationRun } from "../../orchestration/model/orchestration";
import type { RecentProject } from "../../projects/model/recents";
import type { Worktree } from "../../source-control/model/worktrees";
import type { LastTurnRecall } from "../model/editLastTurn";
import type { GoalAction } from "../model/goalCommand";
import type { QuoteRequest } from "../model/quoteDraft";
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
import type { BtwConversation } from "./BtwSheet";
import type { TranscriptPool } from "./TranscriptPool";
import type { useTranscriptJumpVisibility } from "./TranscriptJumpToBottom";
import type { useComposerDockMotion } from "./useComposerDockMotion";

export type SessionBodyActions = {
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
  onModelChange: (sessionId: string, harness: HarnessId, model: string) => void;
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

export type SessionBodyLayout = {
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

export type SessionBodyTranscript = {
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
  navigateBlock: (blockId: string | null, query?: string) => Promise<boolean>;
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

export type SessionBodyComposer = {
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

export type SessionBodyProps = {
  session: Session;
  layout: SessionBodyLayout;
  transcript: SessionBodyTranscript;
  composer: SessionBodyComposer;
  actions: SessionBodyActions;
};
