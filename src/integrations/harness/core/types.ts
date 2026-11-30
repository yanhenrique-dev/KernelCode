import type {
  AgentStepKind,
  Attachment,
  GoalState,
  InterjectionMeta,
  RuntimeMode,
  TaskListItem,
  ToolPreview,
  TurnIntent,
  TurnMetrics,
} from "../../../features/sessions/model/session";
import type {
  SettledQuestion,
  UserQuestion,
} from "../../../features/sessions/model/userQuestion";
export type HarnessEvent =
  | { type: "session.started" }
  | { type: "session.ended"; code?: number | null }
  | { type: "session.error"; message: string }
  | { type: "session.providerBound"; providerSessionId: string }
  /**
   * Server-side session state changed outside a turn (another client named
   * it or moved it to another directory).
   */
  | {
      type: "session.infoChanged";
      title?: string;
      directory?: string;
      /** The server archived (or restored) the session. */
      archived?: boolean;
    }
  /** The bound provider session was deleted behind KernelCode's back. */
  | { type: "session.providerLost"; message: string }
  | { type: "turn.started"; providerTurnId: string }
  /**
   * The provider closed one turn. Unlike the send promise, this is the
   * durable lifecycle boundary: task lists written by the turn settle here,
   * and a non-completed reason becomes a visible notice.
   */
  | { type: "turn.ended"; providerTurnId: string; reason: string }
  | { type: "turn.ready" }
  /** The provider started rewriting the context window. */
  | { type: "compaction.started" }
  /** The rewrite finished or failed; the meter stops spinning. */
  | { type: "compaction.ended" }
  /**
   * The provider committed one queued user message. A session with a matching
   * advertised block (`QueuedMessage.admittedId`) appends it here, at the point
   * the provider actually starts the turn that consumes it.
   */
  | { type: "user.message"; providerMessageId: string }
  | {
      type: "session.configChanged";
      model?: string;
      modelSettings?: Record<string, string>;
    }
  | { type: "status"; text: string; key?: string }
  /** The provider refused the turn until its usage window resets (epoch ms). */
  | { type: "usage.limited"; resetsAt?: number }
  /**
   * The agent has yielded but the turn is not over: work it started is still
   * running and will wake it again. Empty once it is back at work.
   */
  | { type: "background.updated"; tasks: string[] }
  | ({ type: "interjection"; text: string } & InterjectionMeta)
  | { type: "message.delta"; text: string }
  | { type: "message.completed" }
  | {
      type: "image.generated";
      itemId: string;
      data: string;
      name: string;
      alt?: string;
    }
  | {
      type: "image.generated";
      itemId: string;
      path: string;
      name: string;
      mimeType: string;
      size: number;
      alt?: string;
    }
  | { type: "reasoning.delta"; text: string }
  | { type: "reasoning.completed" }
  | {
      type: "tool.started";
      agentModel?: string;
      /** Raw subagent type from the call input (e.g. "explore"). */
      agentType?: string;
      callId: string;
      title: string;
      kind?: string;
      status?: string;
      /** Work the agent left running when it yielded. */
      background?: boolean;
      preview?: ToolPreview;
      /** The questions a live question call is preparing or showing. */
      questions?: UserQuestion[];
      /** The questions a settled question call asked, with what was answered. */
      question?: SettledQuestion;
      /** Every path affected when one structured edit changes multiple files. */
      paths?: string[];
    }
  | {
      type: "tool.updated";
      agentModel?: string;
      /** Raw subagent type from the call input (e.g. "explore"). */
      agentType?: string;
      callId: string;
      title?: string;
      kind?: string;
      status?: string;
      detail?: string;
      preview?: ToolPreview;
      /** The questions a settled question call asked, with what was answered. */
      question?: SettledQuestion;
      /** Every path affected when one structured edit changes multiple files. */
      paths?: string[];
    }
  /** Something a subagent did, mirrored onto its parent Agent tool call. */
  | {
      type: "agent.step";
      /** Tool call id of the parent Agent/Task call. */
      callId?: string;
      /** Child session id when the provider does not name the call. */
      childSessionId?: string;
      /** Provider step identity; repeats merge onto the same row. */
      stepId: string;
      kind: AgentStepKind;
      text: string;
      /** Tool kind for a "tool" step, so it gets the right icon. */
      toolKind?: string;
      status?: string;
      detail?: string;
      preview?: ToolPreview;
      /** The subagent's own name, when the provider only reveals it here. */
      agentName?: string;
      agentType?: string;
    }
  | {
      type: "approval.requested";
      requestId: number;
      title: string;
      kind?: string;
      callId?: string;
      preview?: ToolPreview;
      /** False when the provider can only grant this one operation. */
      allowAlways?: boolean;
    }
  | {
      type: "approval.resolved";
      requestId: number;
      /** "cancelled" = a PermissionRequest hook decided before the user could. */
      decision: "allow" | "always" | "deny" | "cancelled";
    }
  | {
      type: "question.asked";
      requestId: number;
      title?: string;
      questions: UserQuestion[];
      callId?: string;
      autoResolveAt?: number;
    }
  | {
      type: "question.updated";
      requestId: number;
      autoResolveAt?: number;
    }
  | {
      type: "question.resolved";
      requestId: number;
      decision: "answered" | "skipped" | "cancelled";
    }
  | {
      type: "tasks.updated";
      key?: string;
      explanation?: string;
      /** Merge changed items into the existing list instead of replacing it. */
      merge?: boolean;
      /** This snapshot owns its labels, so a changed item text is a rename. */
      authoritative?: boolean;
      /** Provider conversation that owns these items. */
      providerSessionId?: string;
      /** Provider turn that wrote this snapshot, when the provider says. */
      turn?: number;
      items: TaskListItem[];
    }
  | {
      type: "plan";
      text: string;
      /** Merge identity for deltas and the authoritative completed item. */
      key?: string;
      /** Append a stream delta instead of replacing the current snapshot. */
      append?: boolean;
      /** False marks the plan ready for review. */
      streaming?: boolean;
    }
  /** Native harness goal changed; null clears the current goal. */
  | { type: "goal.updated"; goal: GoalState | null }
  /**
   * The route the harness ran its model steps with. The provider records the selection
   * per step, so it is the honest source for the model shown on the session:
   * the picker says what was asked for, this says what ran.
   */
  | { type: "model.selected"; model: string; effort?: string }
  /**
   * Files the harness declared as the turn's deliverables. Recording them here
   * is what turns the cards from a manual pin into the model's own list.
   */
  | {
      type: "deliverables.presented";
      /** Provider turn the files belong to, when the provider says. */
      turn?: number;
      files: { path: string; description?: string }[];
    }
  /** Native plan mode changed outside a plan block. */
  | { type: "plan.mode"; active: boolean }
  | {
      type: "subagent.started";
      parentSessionId: string;
      childSessionId: string;
    }
  | {
      type: "subagent.finished";
      parentSessionId: string;
      childSessionId: string;
      status: "ok" | "error";
      /** Parent tool call that spawned the child, when the provider knows it. */
      callId?: string;
      /** The child's last non-empty assistant message. */
      lastMessage?: string;
    }
  /** Context-window level after the harness's latest request. */
  | {
      type: "context";
      used?: number;
      window?: number;
      prompt?: number;
      cached?: number;
      generated?: number;
      /** Tokens written to the prompt cache in the last request. */
      cacheWrite?: number;
      /** Reasoning tokens produced in the last request. */
      reasoning?: number;
      /**
       * Set by the provider when the level is inferred right after a
       * compaction. A measured reading must leave it unset so the UI stops
       * presenting the number as an estimate.
       */
      estimated?: boolean;
    }
  /** Provider token accounting for the active user turn. */
  | ({ type: "turn.metrics" } & TurnMetrics);

export type ApprovalDecision = "allow" | "always" | "deny";

/** A permission rule the provider stores on its own ("allow always"). */
export type SavedPermission = {
  id: string;
  projectID?: string;
  action: string;
  resource: string;
  created?: number;
  updated?: number;
};

/** A config directory or document, in the order the provider reads them. */
export type ProviderConfigEntry =
  | { type: "directory"; path: string }
  | { type: "document"; path: string; info: Record<string, unknown> };

/** A plugin the provider loaded, with where it came from and its state. */
export type ProviderPlugin = {
  id: string;
  source: {
    type: string;
    target?: string;
    version?: string;
    path?: string;
    /** The registry has a newer version for this package plugin. */
    outdated?: boolean;
    /** An update is in progress for this package plugin. */
    updating?: boolean;
  };
  features?: Record<string, unknown>;
  state?: { status?: string; error?: string; ref?: string };
};

/** The turn is connecting or has just ended; retain the follow-up for later. */
export class TurnNotReadyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TurnNotReadyError";
  }
}

export type HarnessSessionInput = {
  sessionId: string;
  cwd: string;
  model: string;
  modelSettings?: Record<string, string>;
  providerAccountId?: string;
  runtimeMode: RuntimeMode;
  /** Keep provider context in memory; KernelCode owns the saved transcript. */
  ephemeral?: boolean;
  intent?: TurnIntent;
  /**
   * This session drives KernelCode's control CLI, which reaches the app over
   * loopback. Sandboxes deny network by default, so a lead that cannot open
   * that socket cannot supervise its agents at all.
   */
  controlsAgents?: boolean;
  /** Grants this normal turn access to KernelCode's scoped app CLI. */
  appAccess?: boolean;
  onEvent: (event: HarnessEvent) => void;
};

export type SendTurnInput = HarnessSessionInput & {
  text: string;
  /** Provider-only prompt context. It is not part of the visible transcript. */
  context?: string;
  attachments?: Attachment[];
  /** v2 skill ids to attach to the provider prompt (opencode). */
  skillIds?: string[];
  /**
   * Native slash command to execute through the provider's command route.
   * `text` keeps the raw command so an unknown command can fall back to a
   * normal prompt.
   */
  command?: { name: string; text?: string };
  /** Called once the provider has accepted the user turn. */
  onAccepted?: () => void;
};

export type CompactContextInput = HarnessSessionInput;

/**
 * A follow-up admitted into the provider's own prompt queue while its turn
 * runs. It has no event sink: the live turn already routes the session's
 * events, and admission does not start a second stream.
 */
export type QueueTurnInput = Omit<SendTurnInput, "onEvent">;

/** The live state a native prompt queue must still match. */
export type QueueTurnPreflight = {
  sessionId: string;
  cwd: string;
  model: string;
  modelSettings?: Record<string, string>;
  runtimeMode: RuntimeMode;
};

export type SteerTurnInput = {
  sessionId: string;
  cwd: string;
  model: string;
  modelSettings?: Record<string, string>;
  text: string;
  attachments?: Attachment[];
  /** v2 skill ids to attach to the provider prompt (opencode). */
  skillIds?: string[];
};

export type RewindLastTurnInput = CompactContextInput & {
  /** Provider turn boundary for the visible user message, when known. */
  providerTurnId?: string;
  /** When set, Cursor may resend via session/edit_prompt in one RPC. */
  text?: string;
  attachments?: Attachment[];
};

export type RewindLastTurnResult = {
  /** True when the harness already ran the replacement turn. */
  submitted: boolean;
};
