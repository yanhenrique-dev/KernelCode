import type { UserQuestion, SettledQuestion } from "./userQuestion";
import type { HandoffComposerCard } from "./handoff";
import type { NoteCardMeta, NoteComposerCard } from "../../notes";
import type { OrchestrationProposal } from "../../orchestration/model/orchestrationPlan";
import type { DeliverableFile } from "./deliverables";
import type { HarnessId } from "./harness";
import type {
  AgentRunMeta,
  HandoffMeta,
  InterjectionMeta,
  PlanBlockMeta,
  SecondOpinionMeta,
  ToolPreview,
  TurnIntent,
  TurnModel,
  TurnMetrics,
} from "./sessionTurnTypes";

export type BlockRole =
  | "user"
  | "assistant"
  | "image"
  | "reasoning"
  | "tool"
  | "approval"
  | "tasks"
  | "plan"
  | "system"
  | "handoff";

/** A session created by a Mono during this conversation turn. */
export type MonoSpawnedSession = {
  sessionId: string;
  cwd: string;
  title: string;
  harness: HarnessId;
  model: string;
};

export type TaskListItemStatus =
  "pending" | "in_progress" | "completed" | "cancelled";

export type TaskListItem = {
  /** Stable provider identity, when available, for merging status-only updates. */
  id?: string;
  text: string;
  status: TaskListItemStatus;
};

export type TaskListMeta = {
  /** Provider identity for replacing later snapshots of the same list. */
  key?: string;
  /** Provider conversation that produced this list, when the provider scopes task ids to one. */
  providerSessionId?: string;
  /**
   * Provider turn that wrote the latest snapshot. A list belongs to the turn
   * that produced it: a later turn does not inherit an open checklist.
   */
  turn?: number;
  /**
   * The turn that wrote this list is over. Pending items stay pending (the
   * provider never inferred completion), but the card no longer reads as work
   * in flight: it offers the turn-ended state instead.
   */
  settled?: boolean;
  explanation?: string;
  items: TaskListItem[];
};

/** One persisted question/answer in a completed turn's side conversation. */
export type BtwMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  /** Rich harness activity for assistant replies, when available. */
  blocks?: Block[];
};

export type BtwThreadStatus = "running" | "ready" | "error";

/** Independent, read-only "by the way" conversation anchored to a turn. */
export type BtwThread = {
  id: string;
  sourceEndBlockId: string;
  createdAt: number;
  updatedAt: number;
  status: BtwThreadStatus;
  messages: BtwMessage[];
  /** Provider that answered this side thread. */
  harness?: HarnessId;
  /** Selected harness model for this side thread; absent means session default. */
  model?: string;
  /** Provider settings selected for this side thread's model. */
  modelSettings?: Record<string, string>;
  /** Provider-specific side-thread id when the text runner supports resume. */
  providerThreadId?: string;
  error?: string;
  /** Live harness blocks for the in-flight reply; not persisted. */
  pendingBlocks?: Block[];
};

export type AttachmentKind = "image" | "audio" | "file";

export type GeneratedImageMeta = {
  path: string;
  name: string;
  mimeType: string;
  size: number;
  alt?: string;
};

export type Attachment = {
  /** Live transcript only; deliberately excluded from persisted attachments. */
  copyFromPath?: boolean;
  id: string;
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  size: number;
  /** Absolute path when the file lives on disk. */
  path?: string;
  /** Base64 payload for vision images (and pasted blobs) sent to the harness. */
  data?: string;
  /** Object URL for in-session thumbnails. Not persisted. */
  previewUrl?: string;
  /**
   * Fingerprint of the file bytes. The same screenshot pasted twice arrives
   * as two files with two ids, so only the content tells them apart.
   */
  contentHash?: string;
};

export type MonoSessionCompletion = {
  sessionId: string;
  title: string;
  status: "completed" | "failed" | "cancelled";
  /** A single report covering several sessions launched in one Mono turn. */
  sessionCount?: number;
};

export type QueuedMessage = {
  id: string;
  /** User bubble already shown optimistically in a Mono's conversation. */
  blockId?: string;
  text: string;
  attachments: Attachment[];
  noteCard?: NoteComposerCard;
  handoffCard?: HandoffComposerCard;
  intent?: TurnIntent;
  /** An app notification that must wait for an idle Mono, never steer its work. */
  monoSessionCompletion?: MonoSessionCompletion;
  /** Delivery failed; the message remains available to retry or edit. */
  error?: string;
  /**
   * The provider owns this message now: it was admitted into its prompt queue
   * and only the provider's own user-message event may turn it into a block.
   */
  admitted?: boolean;
  /** The provider's admission id, matched by that user-message event. */
  admittedId?: string;
  /** The transcript block appended when the provider consumes the message. */
  admittedBlock?: Block;
};

export type MessageQueueStatus = "active" | "paused" | "resuming";

/** The provider stopped the last turn at a usage limit. */
export type UsageLimit = {
  /** Epoch ms when the provider's window resets, once known. */
  resetsAt?: number;
  /** Send a continue turn once the window resets. */
  resumeAtReset?: boolean;
};

export type Block = {
  id: string;
  role: BlockRole;
  text: string;
  image?: GeneratedImageMeta;
  attachments?: Attachment[];
  streaming?: boolean;
  /** Epoch ms when this user turn started. */
  startedAt?: number;
  /** How long the agent worked on this user turn, in ms. */
  durationMs?: number;
  /** Epoch ms when this message joined a turn that was already running. */
  sentAt?: number;
  /** Stable model label for this turn. Present on newly created user blocks. */
  turnModel?: TurnModel;
  /** Provider turn boundary used to replace this user message, when known. */
  providerTurnId?: string;
  /** User turn saved to the session but not submitted to the harness yet. */
  draft?: boolean;
  /** This user turn activated KernelCode app access for its thread. */
  kernelcode?: boolean;
  /** The Plan or Orchestrator mode this user turn was sent in. */
  intent?: Extract<TurnIntent, "plan" | "orchestrate">;
  /** Stable CLI request that submitted this turn, for safe retries. */
  appRequestId?: string;
  /** Provider-reported token metrics for this user turn, when available. */
  turnMetrics?: TurnMetrics;
  tool?: {
    callId?: string;
    title?: string;
    kind?: string;
    status?: string;
    detail?: string;
    /** Large output left in storage on load; see `loadToolDetail`. */
    detailOmitted?: boolean;
    preview?: ToolPreview;
    /** The questions a live question call is preparing or showing. */
    questions?: UserQuestion[];
    /** The questions a settled question call asked, with what was answered. */
    question?: SettledQuestion;
    /** Every file in a multi-file edit, retained for checkpoint recovery. */
    paths?: string[];
    /** Left running by the agent when it yielded; the turn waits on it. */
    background?: boolean;
  };
  approval?: {
    requestId: number;
    decided?: "allow" | "always" | "deny" | "cancelled";
    /**
     * Whether the provider can honor a persistent "always allow". A one-shot
     * provider leaves this false so the card does not promise a grant it
     * cannot remember.
     */
    allowAlways?: boolean;
  };
  /** Files the user pinned as outputs of this turn. */
  deliverables?: DeliverableFile[];
  /** Inner activity of a delegated run. Present on Agent/Task tool blocks. */
  agentRun?: AgentRunMeta;
  taskList?: TaskListMeta;
  plan?: PlanBlockMeta;
  orchestration?: OrchestrationProposal;
  /** Parent conversation for an internal orchestration worker. */
  orchestrationLeadId?: string;
  /**
   * A turn the app wrote on the user's behalf to keep an orchestration moving.
   * The harness needs it; the transcript hides it, so a run reads as one
   * conversation rather than the user narrating their own agents.
   */
  internal?: boolean;
  /** Hidden app prompt that starts a separate completion report in a Mono chat. */
  monoSessionCompletion?: MonoSessionCompletion;
  /** Accepted session launches, kept on the originating user turn. */
  monoSpawnedSessions?: MonoSpawnedSession[];
  handoff?: HandoffMeta;
  secondOpinion?: SecondOpinionMeta;
  /** Independent read-only side conversations anchored to this user turn. */
  btwThreads?: BtwThread[];
  noteCard?: NoteCardMeta;
  /** Saved artifacts attached to this turn; their bodies live outside chat. */
  artifactCards?: import("../../artifacts/data/artifacts").ArtifactCard[];
  /** Exact CI repair instructions and evidence supplied with this user turn. */
  ciContext?: string;
  /** Mid-turn interjection chrome; system blocks only. Body lives in text. */
  interjection?: InterjectionMeta;
  /**
   * A system row the reader must not miss — an error or an interruption —
   * rather than turn chrome like a status ping. Never folds into the trail.
   */
  notice?: "error" | "interrupt";
  statusKey?: string;
  /** Posted to a Mono's chat by one of its habits, outside any turn. */
  monoHabit?: { id: string; name: string; at: number };
  /** A card a Mono put in its chat; see `features/monos/model/monoCards`. */
  monoCard?: import("../../monos/model/monoCards").MonoCard;
  /**
   * The emoji a Mono answered this user message with. Drawn from its reply
   * when the chat renders; see `features/monos/model/monoReaction`.
   */
  monoReaction?: string;
};
