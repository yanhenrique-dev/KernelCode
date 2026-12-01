import type { ContextUsage } from "./contextUsage";
import type { LocaleKey } from "../../../shared/lib/locale";
import type { HarnessId } from "./harness";
import type {
  Block,
  MessageQueueStatus,
  QueuedMessage,
  UsageLimit,
} from "./sessionBlockTypes";
import type { InboxComposerCard } from "../../inbox/model/githubTasks";
import type { InboxAskContext } from "../../inbox/model/inboxAsk";
import type { NoteComposerCard } from "../../notes";
import type { LinkedWorkItemUpdateCard } from "../../inbox/model/linkedWorkItemActivity";
import type { HandoffComposerCard } from "./handoff";
import type { UserQuestionPrompt } from "./userQuestion";

export type RuntimeMode = "supervised" | "full-access";

/** One GitHub issue or pull request associated with a coding session. */
export type LinkedWorkItem = {
  kind: "issue" | "pr";
  repo: string;
  number: number;
  url: string;
};

export const RUNTIME_MODES: RuntimeMode[] = ["supervised", "full-access"];

export const DEFAULT_RUNTIME_MODE: RuntimeMode = "supervised";

export const RUNTIME_MODE_LABEL: Record<RuntimeMode, string> = {
  supervised: "Supervised",
  "full-access": "Full access",
};

export const RUNTIME_MODE_KEYS: Record<RuntimeMode, LocaleKey> = {
  supervised: "picker.access.mode.supervised",
  "full-access": "picker.access.mode.full_access",
};

export const RUNTIME_MODE_HINT_KEYS: Record<RuntimeMode, LocaleKey> = {
  supervised: "picker.access.hint.supervised",
  "full-access": "picker.access.hint.full_access",
};

export const RUNTIME_MODE_HINT: Record<RuntimeMode, string> = {
  supervised: "Ask before commands and file changes.",
  "full-access":
    "Allow commands, edits, and supported MCP confirmations in non-plan turns without prompts.",
};

/**
 * Retired access modes — auto-accept edits, auto and workspace write — map to
 * supervised, the closed mode. Stored sessions, automations and a host on an
 * older version may still carry those names; upgrading must not grant
 * permissions the user never chose.
 */
export function normalizeRuntimeMode(value: string | null | undefined) {
  if (
    value === "auto-accept-edits" ||
    value === "auto" ||
    value === "workspace-write"
  ) {
    return "supervised";
  }
  return (RUNTIME_MODES as string[]).includes(value ?? "")
    ? (value as RuntimeMode)
    : DEFAULT_RUNTIME_MODE;
}

export type WorkspaceMode = "current" | "worktree";

/** Durable goal state reported by a harness that owns goals natively. */
export type GoalState = {
  id: string;
  objective: string;
  phase: "active" | "paused" | "blocked" | "complete";
  roundsStarted: number;
  maxGoalRounds: number;
  blockedReason?: { code: string; message: string };
};

export type Session = {
  /** Saved and accessible by id, but omitted from the normal session sidebar. */
  sidebarHidden?: boolean;
  /** Archived on the provider side, so the state round-trips with the server. */
  archived?: boolean;
  /** Receipt for an acknowledged session launch handoff. */
  quickLaunchAccepted?: boolean;
  /** Internal worker: displayed in its lead's panel rather than a workspace tab. */
  orchestrationLeadId?: string;
  /** Temporary Inbox conversation: shares the runtime, never saved as a session. */
  inboxAsk?: InboxAskContext;
  id: string;
  harness: HarnessId;
  model: string;
  modelSettings: Record<string, string>;
  runtimeMode: RuntimeMode;
  title: string;
  /** Project / working directory for this session. */
  cwd: string;
  blocks: Block[];
  /** Mono-only database window. Older blocks are fetched separately by the viewer. */
  monoTranscript?: { before: number | null; firstBlockId: string | null };
  /** True while a harness turn is in flight. */
  busy?: boolean;
  /** True while the provider is compacting the context. In-memory only. */
  compacting?: boolean;
  /** The provider has accepted this turn and can take live follow-ups. */
  turnReady?: boolean;
  /**
   * What the live turn is waiting on after the agent yielded with work still
   * running in the background. In-memory only.
   */
  backgroundTasks?: string[];
  /** Follow-ups retained until they have been delivered. */
  queuedMessages?: QueuedMessage[];
  /** Paused after user stops current turn; resuming waits for continued turn. */
  queueStatus?: MessageQueueStatus;
  /** Prevent auto-dispatch while this queued row is being edited. In-memory only. */
  editingQueuedMessageId?: string;
  /** Pending delivery locks this row against edits and deletion. Not persisted. */
  sendingQueuedMessageId?: string;
  /** Last turn hit a provider usage limit; cleared by the next send. In-memory only. */
  usageLimit?: UsageLimit;
  /**
   * Lives only in memory: never saved, never listed with the project's chats.
   * A Mono's habit runs are, and disappear when the run ends.
   */
  ephemeral?: boolean;
  /** Provider-side conversation id. */
  providerSessionId?: string;
  /** Legacy credential profile carried by snapshots from older builds. */
  providerAccountId?: string;
  /** Context-window level reported by the harness. Absent until it reports. */
  context?: ContextUsage;
  /** Current native goal, when the harness exposes one. */
  goal?: GoalState;
  /** Plan mode reported by the harness, when it owns the state. */
  planMode?: boolean;
  /** Bumped when a plan card asks for a revision: the composer arms Plan and
      takes focus. The value is a token, not a flag, so repeats still fire. */
  planAdjustToken?: number;
  /**
   * Composer switched providers, but the previous child is still live.
   * Handoff runs on the next send, not on picker change.
   */
  pendingSwitch?: PendingHarnessSwitch;
  /** Last known branch in the session's working copy. */
  branch?: string;
  /** Selected working copy; cwd remains the project identity. */
  worktreeCwd?: string;
  /** Blank-composer choice; consumed when the first turn starts. */
  workspaceMode?: WorkspaceMode;
  /** Base ref for a worktree that will be created on first send. */
  worktreeBase?: string;
  /** Internal guard while the first turn creates its selected worktree. */
  worktreePreparing?: boolean;
  /** Select a working copy before continuing after the previous one was deleted. */
  worktreeRemoved?: boolean;
  /** One-shot composer text when opening a session from Inbox. */
  composerSeed?: string;
  /** Inbox issue/PR chip shown above the composer. In-memory, one-shot. */
  inboxCard?: InboxComposerCard;
  /** GitHub issue or pull request shown on the persisted session card. */
  linkedWorkItem?: LinkedWorkItem;
  /** Automation that created or last launched this session. */
  automationId?: string;
  /** New linked-item activity shown above the composer. In-memory, one-shot. */
  linkedWorkItemUpdateCard?: LinkedWorkItemUpdateCard;
  /** Note chip shown above the composer. In-memory, one-shot. */
  noteCard?: NoteComposerCard;
  /** Handoff chip shown above the composer. In-memory, one-shot. */
  handoffCard?: HandoffComposerCard;
  /**
   * Live clarifying questions from AskUserQuestion / ask_question / etc.
   * In-memory; request ids do not survive restarts.
   */
  pendingQuestion?: UserQuestionPrompt;
};

export type PendingHarnessSwitch = {
  from: HarnessId;
  fromModel: string;
  fromSettings: Record<string, string>;
  fromProviderSessionId?: string;
  fromProviderAccountId?: string;
  /** The outgoing provider is exhausted; build the recap from the transcript. */
  skipOutgoingRecap?: boolean;
};

export const HARNESS_LABEL: Record<HarnessId, string> = {
  opencode: "opencode",
};

export function harnessSupportsAttachments(): boolean {
  return true;
}

export function hasPendingApproval(blocks: Block[]): boolean {
  return blocks.some((block) => block.approval && !block.approval.decided);
}

export function sessionNeedsInput(session: Session): boolean {
  return (
    !session.worktreeRemoved &&
    (hasPendingApproval(session.blocks) || session.pendingQuestion != null)
  );
}

/**
 * A turn is running, a native goal is still advancing, or a background command
 * is alive. A settled turn alone is not the end of the session's work.
 */
export function sessionHasOpenWork(session: Session): boolean {
  return (
    !!session.busy ||
    (session.backgroundTasks?.length ?? 0) > 0 ||
    session.goal?.phase === "active"
  );
}

/** Working copy the agent and session git UIs should use. */
export function sessionWorkCwd(session: {
  cwd: string;
  worktreeCwd?: string;
}): string {
  return session.worktreeCwd || session.cwd;
}
