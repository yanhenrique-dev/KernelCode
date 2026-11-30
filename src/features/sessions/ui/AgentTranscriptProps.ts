import type { ReactNode } from "react";

import type { ApprovalDecision } from "../../../integrations/harness";
import type { LaunchedSessionView } from "../../monos/model/monoSpawnedSessions";
import type { MessageDelivery } from "../../monos/model/monoMessaging";
import type { MonoLook } from "../../monos/model/mono";
import type {
  Block,
  HarnessId,
  ModelTarget,
  PlanBuildTarget,
} from "../model/session";

/** Everything the transcript window needs from its host surface. */
export type AgentTranscriptProps = {
  blocks: Block[];
  /** Archived messages render immediately, even when first loaded in this visit. */
  historicalBlockIds?: ReadonlySet<string>;
  initialTurns?: number;
  pageSize?: number;
  hasEarlier?: boolean;
  loadEarlierOnScroll?: boolean;
  onLoadEarlier?: (beforePrepend: () => void) => Promise<void>;
  onReturnToLatest?: () => void;
  busy?: boolean;
  /** The session is running, even when this view is paged into older turns. */
  sessionBusy?: boolean;
  cwd?: string;
  /** Who the turns are by, in place of the model: a Mono's name. */
  agentName?: string;
  /** A Mono's mascot and color, in place of the provider's mark. */
  agentMascot?: Pick<MonoLook, "mascot" | "color">;
  /** Keeps short conversations at the bottom and skips prompt-to-top anchoring. */
  bottomAligned?: boolean;
  /** Keeps process in the activity trail, with live progress in the header. */
  inlineWork?: boolean;
  messageDeliveries?: ReadonlyMap<string, MessageDelivery>;
  onRetryMessage?: (blockId: string) => void;
  /** Inspect a Mono turn in the activity sidebar. */
  onShowWork?: (turnId: string, blocks: Block[]) => void;
  activeWorkTurnId?: string;
  /** Open one of a Mono turn's launched sessions in the sidebar. */
  onOpenSession?: (turnId: string, blocks: Block[], sessionId: string) => void;
  /** Launched sessions' live status by id, where this window tracks it. */
  launchedSessions?: ReadonlyMap<string, LaunchedSessionView>;
  /** The launched session open in the sidebar. */
  openSessionId?: string;
  /** Marks when each message was sent, for one conversation kept over days. */
  daySeparators?: boolean;
  /** Leaves token and speed details out of each turn's footer. */
  hideTurnMetrics?: boolean;
  harness?: HarnessId;
  model?: string;
  modelSettings?: Record<string, string>;
  pendingQuestion?: boolean;
  /** Work the agent left running when it yielded; the turn waits on it. */
  backgroundTasks?: string[];
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onAddToChat?: (text: string) => void;
  onSaveNote?: (text: string) => void | Promise<void>;
  onSendDraft?: (block: Block) => boolean | void;
  onRemoveDraft?: (block: Block) => boolean | void;
  onSaveSelectionNote?: (text: string) => void | Promise<void>;
  onOpenFile?: (path: string) => void;
  onOpenArtifact?: (id: string) => void;
  onOpenDiff?: (path: string) => void;
  onOpenPlan?: (blockId: string) => void;
  /** The newest plan card; older plan revisions render muted. */
  latestPlanId?: string;
  /** The newest task list; when the turn is idle it reports what is left. */
  latestTaskBlockId?: string;
  onBuildPlan?: (blockId: string, target?: PlanBuildTarget) => void;
  planBuildTargets?: boolean;
  onSecondOpinion?: (target: ModelTarget, turn: Block[]) => void;
  onHandoff?: (target: ModelTarget, turn: Block[]) => void;
  onEditLastTurn?: () => void;
  editingLastTurn?: boolean;
  onJumpToBottomChange?: (show: boolean) => void;

  onJumpToBottomReady?: (jump: () => void) => void;
  /** Passes a function that renders the turn that holds a block. The render completes before the function returns. */
  onRevealReady?: (reveal: (blockId: string) => boolean) => void;
  onNavigateReady?: (
    navigate: (blockId: string | null, query?: string) => boolean,
  ) => void;
  /** Session-level output shown after the latest reply and before its action row. */
  latestTurnAccessory?: ReactNode;
  /** False while another tab is in front; local transcript state is retained. */
  visible?: boolean;
  /** Kept mounted after its pane closed. Showing it again counts as a new visit. */
  parked?: boolean;
  onScrollerChange?: (el: HTMLDivElement | null) => void;
  /** A worker's transcript: show the orchestrator's turns instead of hiding them. */
  managed?: boolean;
  /** Saved session that omitted tool output is fetched from. */
  sessionId?: string;
  /**
   * Overrides the stored windowing mode. Used by tests and the performance
   * fixture; production reads `kernelcode.transcriptVirtualizer`.
   */
  virtualize?: boolean;
};
