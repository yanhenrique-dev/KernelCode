import { emitPostCompactionContext } from "./opencodeCompactionContext";

function contextWindowFor(properties: Record<string, unknown>): number | undefined {
  const model = asRecord(properties.model);
  const providerID = stringField(model, "providerID");
  const modelID = stringField(model, "id");
  return providerID && modelID
    ? modelContextWindow(`opencode:${providerID}/${modelID}`)
    : undefined;
}
import { TurnNotReadyError } from "../../core/types";
import {
  modelContextWindow,
  nativeModelId,
} from "../../../../features/sessions/model/models";
import type {
  RuntimeMode,
  TurnMetrics,
} from "../../../../features/sessions/model/session";
import { taskListFromToolInput } from "../../../../features/sessions/model/taskList";
import {
  closeHarnessSse,
  execChild,
  killChild,
  resolveOpenCodeBinary,
  unwatchChild,
} from "../../core/child";
import {
  OpenCodeClient,
  OpenCodeHttpError,
  stopOpenCodeSseSupervisor,
  type OpenCodeCommand,
  type OpenCodeConfigEntry,
  type OpenCodeMcpServer,
  type OpenCodeMessage,
  type OpenCodeShell,
  type OpenCodeSkill,
  type OpenCodePlugin,
} from "./opencodeClient";
import {
  appendOpenCodeAssistantTextDelta,
  asRecord,
  assertSupportedOpenCodeVersion,
  buildOpenCodePermissionRules,
  contextBreakdownFromMessageInfo,
  contextExtrasFromMessageInfo,
  contextUsedFromMessageInfo,
  promptTokensFromMessageInfo,
  turnMetricsFromMessageInfo,
  detailFromToolPart,
  eventSessionId,
  isOpenCodeNotFound,
  openCodeChildSessionId,
  openCodeSessionErrorNotice,
  mergeOpenCodeAssistantText,
  messageModelIdentity,
  KNOWN_HIDDEN_AGENTS,
  openCodeSelectionConfig,
  parseOpenCodeModelSlug,
  parseOpenCodeVersion,
  permissionTitle,
  previewFromToolPart,
  rememberBounded,
  sameDirectory,
  sessionErrorMessage,
  stringField,
  textDeltaEvent,
  toOpenCodePromptParts,
  toOpenCodePermissionReply,
  toolKindFromName,
  type OpenCodePart,
} from "./opencodeProtocol";
import {
  existingOpenCodeService,
  resolveOpenCodeV2Service,
} from "./opencodeService";
import {
  clearActiveTurnIfCurrent,
  IGNORED_EVENT_TYPES,
  inboxFallbackOutcome,
  OpenCodeV2InboxTracker,
  openCodeV2ContentText,
  openCodeV2TextPart,
  recordUnknownEvent,
  TEXT_EVENT_TYPES,
  TOOL_EVENT_TYPES,
  type OpenCodeV2InboxOutcome,
} from "./opencodeV2Events";
import {
  agentInputType,
  agentToolTitle,
  composeToolTitle,
  extractShellCommand,
  extractToolSkillName,
  codeToolCallFromCode,
} from "../../core/preview";
import type {
  ApprovalDecision,
  CompactContextInput,
  HarnessEvent,
  HarnessSessionInput,
  RewindLastTurnInput,
  RewindLastTurnResult,
  SavedPermission,
  SendTurnInput,
  SteerTurnInput,
} from "../../core/types";
import {
  questionPromptTitle,
  questionsFromUnknown,
  selectedAnswerLabels,
  settledQuestion,
  type UserQuestion,
  type UserQuestionReply,
} from "../../../../features/sessions/model/userQuestion";
import { harnessMessage } from "../../core/messages";
import { ProviderDeleteUnavailableError } from "../../core/providerDelete";

import { logDebug, logWarn } from "../../../../shared/lib/log";

type PendingApproval = {
  id: string;
  /** `settled` means another client answered it; the local UI just closes. */
  resolve: (decision: ApprovalDecision | "settled") => void;
};

type PendingQuestion = {
  id: string;
  questions: UserQuestion[];
  resolve: (reply: UserQuestionReply | { kind: "settled" }) => void;
};

export type Live = {
  /** KernelCode session the live belongs to; keys liveByThread/resumeByThread. */
  threadId: string;
  client: OpenCodeClient;
  openCodeSessionId: string;
  cwd: string;
  runtimeMode: RuntimeMode;
  planning: boolean;
  onEvent: (event: HarnessEvent) => void;
  approvals: Map<number, PendingApproval>;
  questions: Map<number, PendingQuestion>;
  visibleQuestionId: number | null;
  nextApprovalUiId: number;
  sessionParentById: Map<string, string | undefined>;
  /** Child session id -> the agent tool row that spawned it. */
  subagentSessions: Map<string, string>;
  subagentModels: Map<string, string>;
  /** Child parts that arrived before their row was known. */
  pendingSubagent: Map<string, OpenCodePart[]>;
  /** Background shells running in this live's directory: id -> command. */
  runningShells: Map<string, string>;
  /** Last event seen on the stream, used to avoid parking mid-activity. */
  lastEventAt: number;
  partById: Map<string, OpenCodePart>;
  /** Step metadata by assistant message id, until the step ends. */
  messageInfoById: Map<string, Record<string, unknown>>;
  emittedTextByPartId: Map<string, string>;
  messageRoleById: Map<string, "user" | "assistant" | "hidden">;
  turnMetricsByMessageId: Map<string, TurnMetrics>;
  /** Prompt size of the session's first measured response, before compaction. */
  baselineTokens?: number;
  /** Last context level shown to the UI, used to keep estimates monotonic. */
  lastContextUsed?: number;
  /**
   * Bumped for every measured context reading. A compaction estimate that
   * resolves after a fresh measurement yields to it instead of overwriting it.
   */
  contextEpoch: number;
  cancelled: boolean;
  muteUpdates: boolean;
  turns: Promise<void>;
  turnDone: (() => void) | null;
  turnFailed: ((error: Error) => void) | null;
  turnEndPending: boolean;
  activeTurn: boolean;
  inbox: OpenCodeV2InboxTracker;
  /**
   * The v2 prompt or compaction whose completion the current latch waits
   * for. `id` is unset until the server admits it; `uncorrelated` marks an
   * admission that returned no id, so the next completion has to count.
   */
  awaitedInbox: {
    kind: "turn" | "compaction";
    id?: string;
    uncorrelated?: boolean;
    early?: OpenCodeV2InboxOutcome;
  } | null;
  /** Grace period for a terminal event whose delivery frame was dropped. */
  inboxGraceTimer?: ReturnType<typeof setTimeout>;
  /** Re-armed watchdog that fails a turn after a long silence. */
  turnWatchdog?: ReturnType<typeof setInterval>;
};

type Resume = {
  sessionId: string;
  cwd: string;
};

const COMPACTION_TIMEOUT_MS = 30 * 60_000;
/**
 * Above this share of the pre-compaction level, a live's first measured
 * prompt is the old conversation, not fixed overhead. A reopened live is the
 * common case.
 */
/** A command that never emits a terminal event must not hold the session. */
const COMMAND_TIMEOUT_MS = 10 * 60_000;
/**
 * A terminal event can arrive before its `session.inbox.delivered` frame (the
 * SSE path drops frames under load and the reconnect resync cannot reconstruct
 * it). Wait this long for the delivery before trusting the terminal's own
 * outcome; otherwise the turn stays latched forever with no watchdog.
 */
const INBOX_GRACE_MS = 1_500;
/** A turn with no stream activity for this long is stalled, not merely busy. */
const TURN_STALL_MS = 10 * 60_000;
const TURN_STALL_CHECK_MS = 30_000;
const liveByThread = new Map<string, Live>();
const resumeByThread = new Map<string, Resume>();
const cancelledThreads = new Set<string>();
// Keep preflight rejections across transport stops, but never rewind an older
// server turn for a prompt that was rejected locally.
const unsubmittedTurns = new Map<string, symbol>();
/** A live must not grow its per-event maps without bound over a long session. */
const MAX_TRACKED_PARENTS = 512;
const MAX_TURN_METRICS = 256;

export async function sendOpenCodeTurn(input: SendTurnInput): Promise<void> {
  if (cancelledThreads.delete(input.sessionId)) return;
  const model = parseOpenCodeModelSlug(nativeModelId(input.model));
  if (!model) {
    unsubmittedTurns.set(input.sessionId, Symbol());
    throw new Error(harnessMessage("harness.opencode.model_slug"));
  }
  const unsubmittedTurn = unsubmittedTurns.get(input.sessionId);
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    if (!cancelledThreads.delete(input.sessionId)) {
      unsubmittedTurns.set(input.sessionId, Symbol());
    }
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return;

  live.onEvent = input.onEvent;
  live.runtimeMode = input.runtimeMode;
  live.planning = input.intent === "plan";
  const acceptedInput: SendTurnInput = {
    ...input,
    onAccepted: () => {
      if (unsubmittedTurns.get(input.sessionId) === unsubmittedTurn) {
        unsubmittedTurns.delete(input.sessionId);
      }
      input.onAccepted?.();
    },
  };
  const markUnsubmitted = () =>
    unsubmittedTurns.set(input.sessionId, Symbol());
  live.turns = live.turns
    .catch(() => undefined)
    .then(async () => {
      live.cancelled = false;
      live.muteUpdates = false;
      try {
        await runTurn(live, acceptedInput, model, markUnsubmitted);
      } catch (error) {
        if (live.cancelled) return;
        throw error;
      }
    });
  await live.turns;
}

export async function compactOpenCodeContext(
  input: CompactContextInput,
): Promise<void> {
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    cancelledThreads.delete(input.sessionId);
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return;

  const model = parseOpenCodeModelSlug(nativeModelId(input.model));
  if (!model) {
    throw new Error(harnessMessage("harness.opencode.model_slug"));
  }
  live.onEvent = input.onEvent;
  live.turns = live.turns
    .catch(() => undefined)
    .then(async () => {
      live.cancelled = false;
      live.muteUpdates = false;
      try {
        await runCompaction(live, model);
      } catch (error) {
        if (live.cancelled) return;
        throw error;
      }
    });
  await live.turns;
}

export async function rewindOpenCodeLastTurn(
  input: RewindLastTurnInput,
): Promise<RewindLastTurnResult> {
  if (unsubmittedTurns.has(input.sessionId)) {
    cancelledThreads.delete(input.sessionId);
    return { submitted: false };
  }
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    cancelledThreads.delete(input.sessionId);
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return { submitted: false };

  live.onEvent = input.onEvent;
  await live.turns;
  if (live.activeTurn) {
    throw new Error(harnessMessage("harness.opencode.stop_before_edit"));
  }

  const messageID = await latestOpenCodeUserMessageId(live);
  if (messageID) {
    await live.client.revertSession(live.openCodeSessionId, messageID);
  }
  return { submitted: false };
}

async function latestOpenCodeUserMessageId(
  live: Live,
): Promise<string | undefined> {
  const messages = await live.client.getMessages(live.openCodeSessionId);
  if (messages.length === 0) return undefined;
  const candidates = messages.flatMap((message) => {
    const info = asRecord(message.info);
    if (stringField(info, "role") !== "user") return [];
    const id = stringField(info, "id");
    if (!id) return [];
    const created = asRecord(info?.time)?.created;
    return [
      {
        id,
        created:
          typeof created === "number" && Number.isFinite(created)
            ? created
            : undefined,
      },
    ];
  });
  const timestamped = candidates.filter(
    (candidate): candidate is { id: string; created: number } =>
      candidate.created !== undefined,
  );
  const latest =
    candidates.length > 0 && timestamped.length === candidates.length
      ? timestamped.reduce((current, candidate) =>
          candidate.created >= current.created ? candidate : current,
        )
      : candidates[candidates.length - 1];
  if (!latest) {
    throw new Error(harnessMessage("harness.opencode.no_last_message"));
  }
  return latest.id;
}

export async function steerOpenCodeTurn(input: SteerTurnInput): Promise<void> {
  const live = liveByThread.get(input.sessionId);
  if (!live?.activeTurn)
    throw new TurnNotReadyError(
      harnessMessage("harness.opencode.no_active_turn"),
    );

  const parsed = parseOpenCodeModelSlug(nativeModelId(input.model));
  if (!parsed) {
    throw new Error(harnessMessage("harness.opencode.model_slug"));
  }

  const parts = toOpenCodePromptParts(input.text, input.attachments);
  if (parts.length === 0) return;

  await live.client.promptAsync({
    sessionID: live.openCodeSessionId,
    model: parsed,
    agent: input.modelSettings?.agent,
    variant: input.modelSettings?.variant,
    parts,
    skills: (input.skillIds ?? []).map((id) => ({ id })),
    delivery: "steer",
  });
}

export function respondOpenCodeApproval(
  sessionId: string,
  requestId: number,
  decision: ApprovalDecision,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.approvals.get(requestId);
  if (!pending) return;
  pending.resolve(decision);
}

export function respondOpenCodeQuestion(
  sessionId: string,
  requestId: number,
  reply: UserQuestionReply,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.questions.get(requestId);
  if (!pending) return;
  pending.resolve(reply);
}

export async function cancelOpenCodeTurn(sessionId: string): Promise<void> {
  const live = liveByThread.get(sessionId);
  if (!live) {
    cancelledThreads.add(sessionId);
    return;
  }
  live.cancelled = true;
  live.muteUpdates = true;
  for (const [, pending] of live.approvals) pending.resolve("deny");
  live.approvals.clear();
  for (const [, pending] of live.questions)
    pending.resolve({ kind: "skipped" });
  live.questions.clear();
  try {
    await live.client.abortSession(live.openCodeSessionId);
  } catch (error) {
    // The local turn is stopping, but the server may still be running it.
    // Keep the stop action working and surface why the provider disagreed.
    live.onEvent({
      type: "session.error",
      message: `OpenCode could not stop the turn: ${
        error instanceof Error ? error.message : String(error)
      }`,
    });
  }
  finishActiveTurn(live, [
    { type: "message.completed" },
    { type: "reasoning.completed" },
  ]);
}

async function teardownOpenCodeSession(
  sessionId: string,
  abortProvider: boolean,
): Promise<void> {
  cancelledThreads.delete(sessionId);
  // A pending reconnect must not open a new stream for a stopped session.
  stopOpenCodeSseSupervisor(sessionId);
  const live = liveByThread.get(sessionId);
  liveByThread.delete(sessionId);
  if (live) {
    live.muteUpdates = true;
    for (const [, pending] of live.approvals) pending.resolve("deny");
    live.approvals.clear();
    for (const [, pending] of live.questions)
      pending.resolve({ kind: "skipped" });
    live.questions.clear();
    live.activeTurn = false;
    stopTurnWatchdog(live);
    if (live.inboxGraceTimer !== undefined) {
      clearTimeout(live.inboxGraceTimer);
      live.inboxGraceTimer = undefined;
    }
    live.turnDone?.();
    live.turnDone = null;
    live.turnFailed = null;
    // Parking only drops the app's view; a turn the server started on its own
    // (a finished background command, another client) must keep running.
    if (abortProvider) {
      await live.client.abortSession(live.openCodeSessionId).catch((error) => {
        // Cleanup must still close the stream and reap the child. The stop
        // action already reports the failure to the user; keep a trace here.
        logWarn("OpenCode did not stop the session:", error);
      });
    }
    // The abort is async: a new live can subscribe while it is in flight.
    // Its stream and child belong to the new session, not to this teardown.
    if (!liveByThread.has(sessionId)) {
      await live.client.closeEvents(sessionId);
      unwatchChild(sessionId);
      await killChild(sessionId).catch(() => undefined);
    }
  } else {
    // A stream or server that ended on its own already dropped `live`, but
    // its SSE handlers still hold it until the stream is closed.
    await closeHarnessSse(sessionId).catch(() => undefined);
    if (!liveByThread.has(sessionId)) {
      unwatchChild(sessionId);
      await killChild(sessionId).catch(() => undefined);
    }
  }
}

export async function stopOpenCodeSession(sessionId: string): Promise<void> {
  await teardownOpenCodeSession(sessionId, true);
}

/** Drops the live without aborting server work (idle park). */
export async function parkOpenCodeSession(sessionId: string): Promise<void> {
  await teardownOpenCodeSession(sessionId, false);
}

/**
 * True while a background command runs, or while the stream is still moving:
 * the server starts a follow-up turn on its own when a command exits, and
 * parking in that window would freeze the transcript mid-turn.
 */
export function hasOpenCodeBackgroundWork(sessionId: string): boolean {
  const live = liveByThread.get(sessionId);
  if (!live) return false;
  return (
    live.runningShells.size > 0 || Date.now() - live.lastEventAt < 30_000
  );
}

export async function forgetOpenCodeSession(sessionId: string): Promise<void> {
  resumeByThread.delete(sessionId);
  unsubmittedTurns.delete(sessionId);
  await stopOpenCodeSession(sessionId);
}

/**
 * Reconcile every live stream after the machine wakes. A socket to a local
 * server survives suspend, so this reuses the reconnect resync instead of
 * tearing down a healthy stream; a stream that did drop reopens through its
 * supervisor.
 */
export async function resumeOpenCodeStreams(): Promise<void> {
  await Promise.allSettled(
    [...liveByThread.values()].map((live) =>
      live.client.resyncEvents(live.threadId),
    ),
  );
}

/**
 * Delete a thread's session on the OpenCode server itself. A live thread reuses
 * its client; anything else resolves the service again from the session's cwd,
 * which is also why a disconnected session fails with a reconnect hint.
 */
export async function deleteOpenCodeProviderSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
}): Promise<boolean> {
  const live = liveByThread.get(input.sessionId);
  const providerSessionId = (
    live?.openCodeSessionId ?? input.providerSessionId
  ).trim();
  if (!providerSessionId) return false;
  if (live) {
    await live.client.purgeSession(providerSessionId);
    return true;
  }
  const cwd = resumeByThread.get(input.sessionId)?.cwd ?? input.cwd;
  let client: OpenCodeClient;
  try {
    const { path } = await resolveOpenCodeBinary();
    const service = await resolveOpenCodeV2Service(path, cwd);
    client = new OpenCodeClient(service.url, cwd);
  } catch (error) {
    throw new ProviderDeleteUnavailableError(
      error instanceof Error ? error.message : String(error),
    );
  }
  await client.purgeSession(providerSessionId);
  return true;
}

/**
 * Rename a thread's session on the OpenCode server itself. A live thread reuses
 * its client; anything else resolves the service again from the session's cwd.
 * Resolves false when the thread never reached a provider.
 */
export async function renameOpenCodeProviderSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
  title: string;
}): Promise<boolean> {
  const live = liveByThread.get(input.sessionId);
  const providerSessionId = (
    live?.openCodeSessionId ?? input.providerSessionId
  ).trim();
  const title = input.title.trim();
  if (!providerSessionId || !title) return false;
  if (live) {
    await live.client.updateSession(providerSessionId, { title });
    return true;
  }
  const cwd = resumeByThread.get(input.sessionId)?.cwd ?? input.cwd;
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, cwd);
  const client = new OpenCodeClient(service.url, cwd);
  await client.updateSession(providerSessionId, { title });
  return true;
}

/**
 * The config the server reads for a directory: the config directories first,
 * then the documents that override them.
 */
export async function listOpenCodeConfig(input: {
  cwd: string;
}): Promise<OpenCodeConfigEntry[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.getConfig();
}

/** The shell commands still running for a directory. */
export async function listOpenCodeShells(input: {
  cwd: string;
}): Promise<OpenCodeShell[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.listShells();
}

/** One shell command, including its exit status once it finished. */
export async function getOpenCodeShell(input: {
  cwd: string;
  id: string;
}): Promise<OpenCodeShell> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.getShell(input.id);
}

/**
 * The newest messages of a session, returned oldest first so transcript
 * readers can walk forward. Browser panels poll this while a turn runs; a
 * full-history read would page through the entire session on every tick.
 */
export async function listRecentOpenCodeSessionMessages(input: {
  cwd: string;
  sessionId: string;
  limit?: number;
}): Promise<OpenCodeMessage[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  const messages = await client.getMessages(input.sessionId, {
    order: "desc",
    maxMessages: input.limit ?? 200,
  });
  return messages.reverse();
}

export type OpenCodeSessionContext = {
  used: number;
  window?: number;
  prompt: number;
  cached: number;
  generated: number;
};

/**
 * Context reading of the last assistant step after the newest completed
 * compaction. A reopened session restores the persisted total; this recovers
 * the prompt/cache/generation split for sessions saved before it existed.
 */
export async function readOpenCodeSessionContext(input: {
  cwd: string;
  providerSessionId: string;
}): Promise<OpenCodeSessionContext | undefined> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  const messages = await client.getMessages(input.providerSessionId);
  const info = latestAssistantUsageInfo(messages);
  if (!info) return undefined;
  const used = contextUsedFromMessageInfo(info);
  const breakdown = contextBreakdownFromMessageInfo(info);
  if (used === undefined || !breakdown) return undefined;
  const { providerID, modelID } = messageModelIdentity(info);
  const window =
    providerID && modelID
      ? modelContextWindow(`opencode:${providerID}/${modelID}`)
      : undefined;
  return { used, ...breakdown, ...(window ? { window } : {}) };
}

/** Newest assistant reading after the last completed compaction. */
function latestAssistantUsageInfo(
  messages: OpenCodeMessage[],
): Record<string, unknown> | undefined {
  let boundary = -1;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const info = asRecord(messages[index]?.info);
    if (
      stringField(info, "type") === "compaction" &&
      stringField(info, "status") === "completed"
    ) {
      boundary = index;
      break;
    }
  }
  for (let index = messages.length - 1; index > boundary; index -= 1) {
    const info = asRecord(messages[index]?.info);
    const type = stringField(info, "type") ?? stringField(info, "role");
    if (type !== "assistant") continue;
    if (contextUsedFromMessageInfo(info) === undefined) continue;
    return info ?? undefined;
  }
  return undefined;
}

/** Stops a running shell command the agent left behind. */
export async function stopOpenCodeShell(input: {
  cwd: string;
  id: string;
}): Promise<void> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  await client.deleteShell(input.id);
}

/** The output a shell captured, from an absolute cursor. */
export async function readOpenCodeShellOutput(input: {
  cwd: string;
  id: string;
  cursor?: number;
  limit?: number;
}): Promise<{ output: string; cursor: number; truncated: boolean }> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.shellOutput(input.id, {
    cursor: input.cursor,
    limit: input.limit,
  });
}

/** The skills the server registered for a directory. */
export async function listOpenCodeSkills(input: {
  cwd: string;
}): Promise<OpenCodeSkill[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.listSkills();
}

/** The MCP servers the server resolved for a directory and their state. */
export async function listOpenCodeMcp(input: {
  cwd: string;
}): Promise<OpenCodeMcpServer[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.listMcp();
}

/** The slash commands the server resolves for a directory. */
export async function listOpenCodeCommands(input: {
  cwd: string;
}): Promise<OpenCodeCommand[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.listCommands();
}

/** The plugins the server loaded for a directory. */
export async function listOpenCodePlugins(input: {
  cwd: string;
}): Promise<OpenCodePlugin[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.listPlugins();
}

/** Ask the server whether a plugin has a newer version. */
export async function checkOpenCodePluginUpdates(input: {
  cwd: string;
  target?: string;
}): Promise<OpenCodePlugin[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.checkPluginUpdates(input.target);
}

/** Update the named plugins. */
export async function updateOpenCodePlugins(input: {
  cwd: string;
  targets: string[];
}): Promise<void> {
  if (input.targets.length === 0) return;
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  await client.updatePlugins(input.targets);
}

/**
 * The permission rules the server stores for "allow always" answers. They
 * live on the service, so the list is read from there.
 */
export async function listOpenCodeSavedPermissions(input: {
  cwd: string;
}): Promise<SavedPermission[]> {
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  return client.listSavedPermissions();
}

/** Drop one stored permission rule. */
export async function deleteOpenCodeSavedPermission(input: {
  cwd: string;
  id: string;
}): Promise<void> {
  const id = input.id.trim();
  if (!id) return;
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const client = new OpenCodeClient(service.url, input.cwd);
  await client.deleteSavedPermission(id);
}

/**
 * Archive the session on the server, so the archived state round-trips with
 * the other clients of the same OpenCode service.
 */
export async function archiveOpenCodeProviderSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
  archived: boolean;
}): Promise<boolean> {
  const live = liveByThread.get(input.sessionId);
  const providerSessionId = (
    live?.openCodeSessionId ?? input.providerSessionId
  ).trim();
  if (!providerSessionId) return false;
  if (live) {
    await live.client.updateSession(providerSessionId, {
      archived: input.archived,
    });
    return true;
  }
  const cwd = resumeByThread.get(input.sessionId)?.cwd ?? input.cwd;
  const { path } = await resolveOpenCodeBinary();
  const service = await resolveOpenCodeV2Service(path, cwd);
  const client = new OpenCodeClient(service.url, cwd);
  await client.updateSession(providerSessionId, { archived: input.archived });
  return true;
}

export function bindOpenCodeSession(
  threadId: string,
  providerSessionId: string,
  cwd: string,
): void {
  const sessionId = providerSessionId.trim();
  if (!threadId || !sessionId || !cwd.trim()) return;
  resumeByThread.set(threadId, { sessionId, cwd });
}

export type OpenCodeReconcileResult = {
  /**
   * `alive` keeps the restored binding, `missing` proves the server no longer
   * knows the session and the caller may clear it, `offline` means no check
   * was possible, so nothing changed.
   */
  state: "alive" | "missing" | "offline";
  /** The server still executes a turn for this session. */
  active: boolean;
};

/**
 * Validate one restored binding against the service that is already running,
 * without starting one. `GET /api/session/{id}` proves the session exists;
 * `GET /api/session/active` reports whether its turn survived the restart.
 * Unknown failures report `offline` so a flaky network never strips a valid
 * binding — only a decisive 404 may clear one.
 */
export async function reconcileOpenCodeSession(input: {
  sessionId: string;
  providerSessionId: string;
  cwd: string;
}): Promise<OpenCodeReconcileResult> {
  const providerSessionId = input.providerSessionId.trim();
  if (!providerSessionId) return { state: "missing", active: false };
  try {
    const { path } = await resolveOpenCodeBinary();
    const service = await existingOpenCodeService(path, input.cwd);
    if (!service) return { state: "offline", active: false };
    const client = new OpenCodeClient(service.url, input.cwd);
    await client.getSession(providerSessionId);
    const activeIds = await client
      .listActiveSessions()
      .catch(() => [] as string[]);
    return { state: "alive", active: activeIds.includes(providerSessionId) };
  } catch (error) {
    if (isOpenCodeNotFound(error) || isHttpNotFound(error)) {
      return { state: "missing", active: false };
    }
    return { state: "offline", active: false };
  }
}

async function ensureLive(input: HarnessSessionInput): Promise<Live> {
  const existing = liveByThread.get(input.sessionId);
  if (existing && existing.cwd === input.cwd) {
    existing.onEvent = input.onEvent;
    if (existing.runtimeMode !== input.runtimeMode) {
      await existing.client.updateSession(existing.openCodeSessionId, {
        permission: buildOpenCodePermissionRules(input.runtimeMode),
      });
    }
    existing.runtimeMode = input.runtimeMode;
    return existing;
  }
  if (existing) {
    resumeByThread.delete(input.sessionId);
    await stopOpenCodeSession(input.sessionId);
  }

  const resume = resumeByThread.get(input.sessionId);
  const canResume = resume != null && resume.cwd === input.cwd;
  if (resume && resume.cwd !== input.cwd) {
    resumeByThread.delete(input.sessionId);
  }

  const { path } = await resolveOpenCodeBinary();
  await assertOpenCodeVersion(path, input.cwd);

  const liveRef: { current: Live | null } = { current: null };
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const serverUrl = service?.url ?? "";

  try {
    const client = new OpenCodeClient(serverUrl, input.cwd);
    const openCodeSession = await resolveSession(client, {
      resume: canResume ? resume : undefined,
      runtimeMode: input.runtimeMode,
      cwd: input.cwd,
    });
    if (canResume) {
      await repairUnsupportedFileTurn(client, openCodeSession.id).catch(
        (error: unknown) =>
          logDebug("opencode attachment recovery", error),
      );
    }

    const live: Live = {
      threadId: input.sessionId,
      client,
      openCodeSessionId: openCodeSession.id,
      cwd: input.cwd,
      runtimeMode: input.runtimeMode,
      planning: input.intent === "plan",
      onEvent: input.onEvent,
      approvals: new Map(),
      questions: new Map(),
      visibleQuestionId: null,
      nextApprovalUiId: 1,
      sessionParentById: new Map(),
      subagentSessions: new Map(),
      subagentModels: new Map(),
      pendingSubagent: new Map(),
      runningShells: new Map(),
      lastEventAt: Date.now(),
      partById: new Map(),
      messageInfoById: new Map(),
      emittedTextByPartId: new Map(),
      messageRoleById: new Map(),
      turnMetricsByMessageId: new Map(),
      contextEpoch: 0,
      cancelled: false,
      muteUpdates: false,
      turns: Promise.resolve(),
      turnDone: null,
      turnFailed: null,
      turnEndPending: false,
      activeTurn: false,
      inbox: new OpenCodeV2InboxTracker(),
      awaitedInbox: null,
    };
    liveRef.current = live;
    liveByThread.set(input.sessionId, live);
    resumeByThread.set(input.sessionId, {
      sessionId: openCodeSession.id,
      cwd: input.cwd,
    });

    await client.subscribeEvents(
      input.sessionId,
      (event) => {
        if (live.muteUpdates) return;
        const turn = live.turnDone;
        void handleEvent(live, event).catch((error: unknown) => {
          if (live.muteUpdates || live.turnDone !== turn) return;
          // Failed ancestry lookups or replies must end the turn visibly;
          // otherwise a child can remain blocked on an unanswered request.
          live.onEvent({
            type: "session.error",
            message: `Could not route OpenCode event: ${error instanceof Error ? error.message : String(error)}`,
          });
          finishActiveTurn(live);
        });
      },
      (context) => {
        if (live.muteUpdates || live.cancelled) return;
        const message =
          context?.error?.trim() || "OpenCode event stream ended unexpectedly.";
        if (context?.dropped) {
          live.onEvent({
            type: "status",
            text: `OpenCode event stream dropped ${context.dropped} frame(s) before reconnecting.`,
          });
        }
        // The queued prompt only reports through the SSE stream. Reusing a
        // Live after this point accepts the next prompt but can never observe
        // it, which looks like a dead thread.
        liveByThread.delete(input.sessionId);
        const failed = live.turnFailed;
        stopTurnWatchdog(live);
        if (live.inboxGraceTimer !== undefined) {
          clearTimeout(live.inboxGraceTimer);
          live.inboxGraceTimer = undefined;
        }
        live.turnDone = null;
        live.turnFailed = null;
        live.muteUpdates = true;
        for (const pending of live.approvals.values()) pending.resolve("deny");
        live.approvals.clear();
        for (const pending of live.questions.values())
          pending.resolve({ kind: "skipped" });
        live.questions.clear();
        unwatchChild(input.sessionId);
        void killChild(input.sessionId)
          .catch(() => undefined)
          .then(() => {
            if (failed) {
              failed(new Error(message));
            } else {
              live.onEvent({ type: "session.error", message });
            }
          });
      },
      // A reconnect rebuilds the missed tail of the turn: pending prompts,
      // transcript parts and the terminal event that ended the execution
      // while no stream was attached.
      {
        sessionID: openCodeSession.id,
        turnPending: () =>
          Boolean(
            live.awaitedInbox &&
              (live.awaitedInbox.id || live.awaitedInbox.uncorrelated),
          ),
        awaitedInboxID: () => live.awaitedInbox?.id,
        ownsSession: (sessionID) => isDescendantSession(live, sessionID),
      },
    );

    live.onEvent({
      type: "session.providerBound",
      providerSessionId: openCodeSession.id,
    });
    live.onEvent({ type: "session.started" });
    return live;
  } catch (error) {
    await stopOpenCodeSession(input.sessionId);
    throw error;
  }
}

async function resolveSession(
  client: OpenCodeClient,
  input: {
    resume?: Resume;
    runtimeMode: RuntimeMode;
    cwd: string;
  },
) {
  const permission = buildOpenCodePermissionRules(input.runtimeMode);
  if (input.resume) {
    try {
      const adopted = await client.getSession(input.resume.sessionId);
      if (!adopted.directory || sameDirectory(adopted.directory, input.cwd)) {
        await client.updateSession(adopted.id, { permission });
        return adopted;
      }
      const forked = await client.forkSession(adopted.id, input.cwd);
      await client.updateSession(forked.id, { permission });
      return forked;
    } catch (error) {
      if (
        !isOpenCodeNotFound(error) &&
        !isHttpNotFound(error) &&
        !isEmptySessionFork(error)
      )
        throw error;
    }
  }
  return client.createSession({ permission });
}

/** v2 refuses to fork a session without history; nothing is lost by starting fresh. */
function isEmptySessionFork(error: unknown): boolean {
  return (
    error instanceof OpenCodeHttpError &&
    error.status === 400 &&
    stringField(asRecord(error.body), "kind") === "empty_session"
  );
}

async function runTurn(
  live: Live,
  input: SendTurnInput,
  parsed: { providerID: string; modelID: string },
  onPreSubmissionFailure: () => void,
): Promise<void> {
  const command = input.command;
  const promptText = input.context
    ? `${input.text}\n\n${input.context}`
    : input.text;
  const parts = command
    ? []
    : toOpenCodePromptParts(promptText, input.attachments);
  if (!command && parts.length === 0) return;

  let resolveTurn: (() => void) | null = null;
  const turnPromise = new Promise<void>((resolve, reject) => {
    resolveTurn = resolve;
    live.turnDone = resolve;
    live.turnFailed = reject;
  });
  live.activeTurn = true;
  live.turnMetricsByMessageId.clear();
  live.awaitedInbox = { kind: "turn" };
  armTurnWatchdog(live, () => live.turnDone === resolveTurn);
  settlePendingTurn(live);
  const timer = command
    ? setTimeout(
        () => live.turnFailed?.(new Error("OpenCode command timed out")),
        COMMAND_TIMEOUT_MS,
      )
    : undefined;

  const admitPrompt = async () => {
    const fallbackParts = toOpenCodePromptParts(
      promptText,
      input.attachments,
    );
    if (fallbackParts.length === 0) return;
    const inboxID = await live.client.promptAsync({
      sessionID: live.openCodeSessionId,
      model: parsed,
      agent: openCodeAgentForTurn(input),
      variant: input.modelSettings?.variant,
      parts: fallbackParts,
      skills: (input.skillIds ?? []).map((id) => ({ id })),
      onPreSubmissionFailure,
    });
    input.onAccepted?.();
    admitAwaitedInbox(live, inboxID);
    settlePendingTurn(live);
  };

  try {
    if (command) {
      try {
        await live.client.runCommand({
          sessionID: live.openCodeSessionId,
          name: command.name,
          text: command.text,
          model: parsed,
          agent: openCodeAgentForTurn(input),
          variant: input.modelSettings?.variant,
          onPreSubmissionFailure,
        });
        input.onAccepted?.();
        admitAwaitedInbox(live, undefined);
        settlePendingTurn(live);
      } catch (error) {
        // An unknown or malformed slash command stays a normal prompt, which
        // is how it behaved before the command route existed.
        const status =
          error instanceof OpenCodeHttpError ? error.status : undefined;
        if (status !== 404 && status !== 400) throw error;
        if (timer !== undefined) clearTimeout(timer);
        await admitPrompt();
      }
    } else {
      const inboxID = await live.client.promptAsync({
        sessionID: live.openCodeSessionId,
        model: parsed,
        agent: openCodeAgentForTurn(input),
        variant: input.modelSettings?.variant,
        parts,
        skills: (input.skillIds ?? []).map((id) => ({ id })),
        onPreSubmissionFailure,
      });
      input.onAccepted?.();
      admitAwaitedInbox(live, inboxID);
      settlePendingTurn(live);
    }
    await turnPromise;
  } catch (error) {
    if (live.cancelled) return;
    live.onEvent({
      type: "session.error",
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    stopTurnWatchdog(live);
    // A turn that never admitted, or that failed through a timeout or the
    // stall watchdog, rejects its promise without a terminal event.
    clearActiveTurnIfCurrent(live, resolveTurn);
    live.awaitedInbox = null;
    live.turnDone = null;
    live.turnFailed = null;
  }
}

async function runCompaction(
  live: Live,
  model: { providerID: string; modelID: string },
): Promise<void> {
  // The compaction only queues. Hold the turn chain until it actually
  // ends so the next prompt is not sent into a context being rewritten.
  const finished = new Promise<void>((resolve, reject) => {
    live.turnDone = resolve;
    live.turnFailed = reject;
  });
  // Rejections can land before the admission request returns.
  finished.catch(() => undefined);
  live.awaitedInbox = { kind: "compaction" };
  const timer = setTimeout(
    () => live.turnFailed?.(new Error("OpenCode compaction timed out")),
    COMPACTION_TIMEOUT_MS,
  );
  try {
    const inboxID = await live.client.summarizeSession(
      live.openCodeSessionId,
      model,
    );
    admitAwaitedInbox(live, inboxID);
    await finished;
  } finally {
    clearTimeout(timer);
    live.awaitedInbox = null;
    live.turnDone = null;
    live.turnFailed = null;
  }
}

function admitAwaitedInbox(live: Live, inboxID: string | undefined): void {
  const awaited = live.awaitedInbox;
  if (!awaited) return;
  awaited.id = inboxID;
  awaited.uncorrelated = !inboxID;
  // Fast runs can finish before the admission response. Prefer the tracked
  // result; an early uncorrelated event might belong to a previously stopped
  // run, so only use it when inbox correlation is unavailable.
  finishAwaitedInbox(
    live,
    !inboxID || !live.inbox.reportsDelivery ? awaited.early : undefined,
  );
}

/**
 * Routes v2 completion events through the awaited inbox item. Returns true
 * when the event belongs to that gate, settling the waiter only when the
 * event finished the item it waits for; earlier runs' late events are dropped.
 */
function gateAwaitedInbox(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): boolean {
  const awaited = live.awaitedInbox;
  if (!awaited) return false;
  const terminal =
    type === "session.idle" ||
    type.startsWith("session.execution.") ||
    (type === "session.status" &&
      stringField(asRecord(properties.status), "type") === "idle");
  const compactionEnd =
    type === "session.compaction.ended" || type === "session.compaction.failed";
  if (compactionEnd) {
    live.onEvent({ type: "compaction.ended" });
    if (type === "session.compaction.ended") {
      // `emitPostCompactionContext` publishes its estimate synchronously
      // before the first await, so the update lands under this generation
      // even if the next prompt starts while the message fetch is in flight.
      void emitPostCompactionContext(
        live,
        properties,
        contextWindowFor(properties),
      ).catch((error: unknown) =>
        logDebug("opencode post-compaction context", error),
      );
    }
  }
  if (!terminal && !compactionEnd) return false;
  if (!awaited.id) {
    if (awaited.uncorrelated) {
      finishAwaitedInbox(
        live,
        inboxFallbackOutcome(type, properties, awaited.kind),
      );
    } else {
      awaited.early ??= inboxFallbackOutcome(type, properties, awaited.kind);
    }
    return true;
  }
  if (live.inbox.outcome(awaited.id)) {
    finishAwaitedInbox(live);
  } else if (!live.inbox.reportsDelivery) {
    // Servers that never report inbox delivery cannot be correlated; keep the
    // uncorrelated completion so a turn cannot wait forever.
    finishAwaitedInbox(
      live,
      inboxFallbackOutcome(type, properties, awaited.kind),
    );
  } else if (live.inboxGraceTimer === undefined) {
    // The delivery frame can be dropped by the SSE caps or lost across a
    // reconnect. Without it this terminal would be swallowed and the turn
    // would stay busy forever. Give delivery a short grace period, then trust
    // the terminal event's own outcome.
    //
    // Only a terminal that can settle this kind arms the timer: a compaction
    // terminal during a turn would arm it, consume the real execution
    // terminal inside the window and leave the turn to the stall watchdog.
    const fallback = inboxFallbackOutcome(type, properties, awaited.kind);
    if (!fallback) return true;
    const inboxID = awaited.id;
    live.inboxGraceTimer = setTimeout(() => {
      live.inboxGraceTimer = undefined;
      if (live.awaitedInbox?.id !== inboxID) return;
      if (live.inbox.outcome(inboxID)) {
        finishAwaitedInbox(live);
        return;
      }
      finishAwaitedInbox(live, fallback);
    }, INBOX_GRACE_MS);
  }
  return true;
}

function finishAwaitedInbox(
  live: Live,
  fallback?: OpenCodeV2InboxOutcome,
): void {
  const awaited = live.awaitedInbox;
  const outcome = (awaited?.id && live.inbox.outcome(awaited.id)) || fallback;
  if (!awaited || !outcome) return;
  if (live.inboxGraceTimer !== undefined) {
    clearTimeout(live.inboxGraceTimer);
    live.inboxGraceTimer = undefined;
  }
  live.awaitedInbox = null;
  if (awaited.kind === "compaction") {
    const done = live.turnDone;
    const failed = live.turnFailed;
    live.turnDone = null;
    live.turnFailed = null;
    if (outcome.kind === "succeeded") done?.();
    else
      failed?.(
        new Error(
          outcome.kind === "failed"
            ? (openCodeSessionErrorNotice(outcome.error) ??
              "OpenCode compaction was interrupted")
            : "OpenCode compaction was interrupted",
        ),
      );
    return;
  }
  if (outcome.kind === "failed") {
    const notice = openCodeSessionErrorNotice(outcome.error);
    if (notice) live.onEvent({ type: "session.error", message: notice });
    finishActiveTurn(live);
    return;
  }
  finishActiveTurn(live, [
    { type: "message.completed" },
    { type: "reasoning.completed" },
  ]);
}

async function handleEvent(
  live: Live,
  event: Record<string, unknown>,
): Promise<void> {
  const type = typeof event.type === "string" ? event.type : "";
  const properties = asRecord(event.properties) ?? {};
  if (!type || IGNORED_EVENT_TYPES.has(type)) return;
  live.lastEventAt = Date.now();

  // Background commands are project-scoped on the server, so every live in
  // the same directory records them. While one runs, the app keeps the stream
  // open instead of parking the session (see hasOpenCodeBackgroundWork).
  if (type === "shell.created" || type === "shell.exited") {
    const info = asRecord(properties.info);
    const id =
      type === "shell.created"
        ? stringField(info, "id")
        : (stringField(properties, "id") ?? stringField(info, "id"));
    if (!id) return;
    const command = stringField(info, "command");
    const directory =
      stringField(asRecord(event.location), "directory") ??
      stringField(info, "cwd");
    for (const candidate of liveByThread.values()) {
      if (type === "shell.created") {
        if (!directory || !sameDirectory(directory, candidate.cwd)) continue;
        if (command) candidate.runningShells.set(id, command);
      } else if (!candidate.runningShells.has(id)) {
        continue;
      }
      if (type === "shell.exited") candidate.runningShells.delete(id);
      candidate.onEvent({
        type: "background.updated",
        tasks: [...candidate.runningShells.values()],
      });
    }
    return;
  }

  // Session lifecycle events establish ancestry, including nested subagents.
  // Record them before applying the parent transcript's session filter.
  if (type === "session.created" || type === "session.updated") {
    const id =
      stringField(properties, "sessionID") ??
      stringField(asRecord(properties.info), "id");
    const parentId =
      stringField(properties, "parentID") ??
      stringField(asRecord(properties.info), "parentID");
    if (id) {
      // A later `session.updated` may omit parentID; erasing a known parent
      // would make a child look foreign and drop its events. Keep the first
      // definitive value (including the undefined root marker).
      if (parentId !== undefined) {
        rememberBounded(
          live.sessionParentById,
          id,
          parentId,
          MAX_TRACKED_PARENTS,
        );
      } else if (!live.sessionParentById.has(id)) {
        rememberBounded(
          live.sessionParentById,
          id,
          undefined,
          MAX_TRACKED_PARENTS,
        );
      }
    }
    return;
  }

  // Multi-client coherence: another client may rename, move, archive or
  // delete the bound session between turns. Reflect the server's truth before
  // turn routing filters events for foreign sessions out.
  if (
    (type === "session.renamed" ||
      type === "session.moved" ||
      type === "session.archived" ||
      type === "session.unarchived" ||
      type === "session.deleted" ||
      type === "session.model.selected" ||
      type === "session.agent.selected") &&
    eventSessionId(event) === live.openCodeSessionId
  ) {
    applyExternalSessionChange(live, type, properties);
    return;
  }

  const payloadSessionId = eventSessionId(event);
  if (payloadSessionId && payloadSessionId !== live.openCodeSessionId) {
    // A child that goes idle or fails is done, whoever spawned it. Say so
    // before the filter below drops the event: the parent's row needs it to
    // stop animating, and the parent's own turn must stay untouched.
    const childCallId = live.subagentSessions.get(payloadSessionId);
    const childStatus =
      type === "session.error"
        ? "error"
        : type === "session.idle" ||
            (type === "session.status" &&
              stringField(asRecord(properties.status), "type") === "idle")
          ? "ok"
          : undefined;
    if (childCallId && childStatus) {
      live.onEvent({
        type: "subagent.finished",
        parentSessionId: live.openCodeSessionId,
        childSessionId: payloadSessionId,
        status: childStatus,
        callId: childCallId,
      });
    }
    if (isNativePartEvent(type)) {
      handleSubagentV2(live, payloadSessionId, type, properties);
      return;
    }
    // Only blocking interactions and their confirmations are forwarded
    // otherwise. In particular, a child's idle/error event must never finish
    // the parent's active turn.
    if (
      type !== "permission.asked" &&
      type !== "question.asked" &&
      type !== "permission.replied" &&
      type !== "form.replied" &&
      type !== "form.cancelled"
    )
      return;
    const turn = live.turnDone;
    if (!(await isDescendantSession(live, payloadSessionId))) return;
    if (live.muteUpdates || live.turnDone !== turn) return;
  } else {
    live.inbox.observe(type, properties);
    if (gateAwaitedInbox(live, type, properties)) return;
  }

  switch (type) {
    case "session.step.started":
    case "session.step.ended":
    case "session.step.failed":
      applyStep(live, type, properties);
      break;
    case "session.text.started":
    case "session.text.delta":
    case "session.text.ended":
    case "session.reasoning.started":
    case "session.reasoning.delta":
    case "session.reasoning.ended":
      applyTextEvent(live, type, properties);
      break;
    case "session.tool.input.started":
    case "session.tool.called":
    case "session.tool.progress":
    case "session.tool.success":
    case "session.tool.failed": {
      const part = buildToolPart(live, type, properties);
      if (part) {
        live.partById.set(part.id, part);
        emitTool(live, part);
      }
      break;
    }
    case "session.snapshot":
      applySnapshot(live, properties);
      break;
    case "permission.asked": {
      const id =
        stringField(properties, "id") ?? stringField(properties, "requestID");
      if (!id) break;
      if ([...live.approvals.values()].some((pending) => pending.id === id))
        break;
      const permission = stringField(properties, "permission") ?? "tool";
      const patterns = Array.isArray(properties.patterns)
        ? properties.patterns.filter(
            (item): item is string => typeof item === "string",
          )
        : [];
      const metadata = asRecord(properties.metadata) ?? {};
      const callId =
        stringField(asRecord(properties.tool), "callID") ??
        stringField(properties, "callID") ??
        stringField(properties, "toolCallId") ??
        stringField(metadata, "callID") ??
        stringField(metadata, "toolCallId");
      const kind = toolKindFromName(permission, { mcp: false });
      const preview =
        previewFromToolPart({
          id,
          type: "tool",
          tool: permission,
          state: {
            ...metadata,
            input:
              metadata.input ??
              (patterns[0] ? { path: patterns[0] } : undefined),
          },
        }) ??
        (patterns[0]
          ? previewFromToolPart({
              id,
              type: "tool",
              tool: permission,
              state: { input: { path: patterns[0], pattern: patterns[0] } },
            })
          : undefined);
      const title =
        composeToolTitle({
          kind,
          title: permissionTitle(permission, patterns),
          command:
            extractShellCommand(metadata.input) ??
            (permission === "bash" ? patterns[0] : undefined),
          skill: extractToolSkillName(permission, metadata.input),
          path: preview?.path,
          query: preview?.query,
          previewKind: preview?.kind,
        }) || permissionTitle(permission, patterns);
      if (live.planning) {
        const decision =
          kind === "read" || kind === "search" ? "allow" : "deny";
        await live.client.replyPermission(
          id,
          toOpenCodePermissionReply(decision),
        );
        break;
      }
      if (live.runtimeMode === "full-access") {
        await live.client.replyPermission(id, "once");
        break;
      }
      const uiId = live.nextApprovalUiId++;
      const pending = waitApproval(live, uiId, id);
      if (callId) {
        live.onEvent({
          type: "tool.updated",
          callId,
          title,
          kind,
          preview,
        });
      }
      live.onEvent({
        type: "approval.requested",
        requestId: uiId,
        title,
        kind,
        callId,
        preview,
      });
      await pending;
      break;
    }
    case "question.asked": {
      const id =
        stringField(properties, "id") ?? stringField(properties, "requestID");
      if (!id) break;
      if ([...live.questions.values()].some((pending) => pending.id === id))
        break;
      const questions = questionsFromUnknown(properties);
      const uiId = live.nextApprovalUiId++;
      const pending = waitQuestion(live, uiId, id, questions);
      showNextQuestion(live);
      await pending;
      break;
    }
    case "permission.replied": {
      // Confirmation that a permission is settled, possibly answered by
      // another client. The provider id lives in `requestID`, not `id`.
      const requestID =
        stringField(properties, "requestID") ?? stringField(properties, "id");
      if (requestID) settlePendingApproval(live, requestID);
      break;
    }
    case "form.replied": {
      const formID =
        stringField(properties, "id") ?? stringField(properties, "formID");
      if (formID) settlePendingQuestion(live, formID);
      break;
    }
    case "form.cancelled": {
      const formID =
        stringField(properties, "id") ?? stringField(properties, "formID");
      if (formID) settlePendingQuestion(live, formID);
      break;
    }
    case "session.execution.succeeded":
    case "session.execution.interrupted":
      if (live.activeTurn) {
        finishActiveTurn(live, [
          { type: "message.completed" },
          { type: "reasoning.completed" },
        ]);
      }
      break;
    case "session.execution.failed": {
      const notice = openCodeSessionErrorNotice(properties.error);
      if (notice) live.onEvent({ type: "session.error", message: notice });
      if (live.turnDone) finishActiveTurn(live);
      break;
    }
    case "session.status": {
      const status = asRecord(properties.status);
      const statusType = stringField(status, "type");
      if (statusType === "retry") {
        const message = stringField(status, "message");
        if (message) live.onEvent({ type: "status", text: message });
        break;
      }
      if (statusType === "idle" && live.activeTurn) {
        finishActiveTurn(live, [
          { type: "message.completed" },
          { type: "reasoning.completed" },
        ]);
      }
      break;
    }
    case "session.idle": {
      if (live.activeTurn) {
        finishActiveTurn(live, [
          { type: "message.completed" },
          { type: "reasoning.completed" },
        ]);
      }
      break;
    }
    case "session.error": {
      // An aborted run is the user's own stop: close the turn without an
      // error block.
      const notice = openCodeSessionErrorNotice(properties.error);
      if (notice) live.onEvent({ type: "session.error", message: notice });
      // A stale failure with nothing waiting must not be saved as the next
      // turn's completion.
      if (live.turnDone) {
        finishActiveTurn(live);
      }
      break;
    }
    case "session.retry.scheduled": {
      const error = asRecord(properties.error);
      const attempt =
        typeof properties.attempt === "number" ? properties.attempt : undefined;
      const reason = stringField(error, "message");
      const text = `Retrying${attempt ? ` (attempt ${attempt})` : ""}${reason ? `: ${reason}` : ""}`;
      live.onEvent({ type: "status", text });
      break;
    }
    case "session.inbox.delivered":
      // Consumed by the inbox observer and the await gate, not the UI.
      break;
    case "session.compaction.started":
      live.onEvent({ type: "compaction.started" });
      break;
    case "session.compaction.ended":
      live.onEvent({ type: "compaction.ended" });
      void emitPostCompactionContext(
        live,
        properties,
        contextWindowFor(properties),
      ).catch((error: unknown) =>
        logDebug("opencode post-compaction context", error),
      );
      break;
    case "session.compaction.failed":
      live.onEvent({ type: "compaction.ended" });
      break;
    default:
      recordUnknownEvent(type);
      break;
  }
}

function isNativePartEvent(type: string): boolean {
  return (
    TEXT_EVENT_TYPES.has(type) ||
    TOOL_EVENT_TYPES.has(type) ||
    type === "session.step.started" ||
    type === "session.step.ended" ||
    type === "session.step.failed" ||
    type === "session.snapshot"
  );
}

/** Build the assistant message info a v2 step describes. */
function messageInfoFromStep(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): Record<string, unknown> | null {
  const sessionID = stringField(properties, "sessionID");
  const messageID = stringField(properties, "assistantMessageID");
  if (!sessionID || !messageID) return null;
  if (type === "session.step.started") {
    const model = asRecord(properties.model);
    const info = {
      id: messageID,
      sessionID,
      role: "assistant",
      agent: stringField(properties, "agent"),
      providerID: stringField(model, "providerID"),
      modelID: stringField(model, "id"),
    };
    live.messageInfoById.set(messageID, info);
    return info;
  }
  const base = live.messageInfoById.get(messageID) ?? {
    id: messageID,
    sessionID,
    role: "assistant",
  };
  const info: Record<string, unknown> = { ...base };
  if (properties.tokens !== undefined) info.tokens = properties.tokens;
  if (properties.cost !== undefined) info.cost = properties.cost;
  if (properties.error !== undefined) info.error = properties.error;
  if (type === "session.step.ended" || type === "session.step.failed") {
    live.messageInfoById.delete(messageID);
  }
  return info;
}

function applyStep(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): void {
  const info = messageInfoFromStep(live, type, properties);
  if (!info) return;
  const id = stringField(info, "id");
  const agent = stringField(info, "agent");
  const hidden = agent != null && KNOWN_HIDDEN_AGENTS.has(agent);
  if (id) {
    live.messageRoleById.set(id, hidden ? "hidden" : "assistant");
  }
  // A compaction assistant's usage describes the summarization call, not
  // the rebuilt context. Keep the previous meter value until a real turn
  // reports the post-compaction window level.
  if (!hidden) emitContext(live, info);
}

function applyTextEvent(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): void {
  const delta = type.endsWith(".delta");
  const ended = type.endsWith(".ended");
  const text = delta
    ? typeof properties.delta === "string"
      ? properties.delta
      : ""
    : ended
      ? typeof properties.text === "string"
        ? properties.text
        : undefined
      : "";
  if (delta && (!text || text.length === 0)) return;
  if (ended && text === undefined) return;
  const part = openCodeV2TextPart(type, properties, text ?? "");
  if (!part) return;
  const existing = live.partById.get(part.id);
  if (delta && existing) {
    const previous = live.emittedTextByPartId.get(part.id) ?? existing.text ?? "";
    const { nextText, deltaToEmit } = appendOpenCodeAssistantTextDelta(
      previous,
      text ?? "",
    );
    live.emittedTextByPartId.set(part.id, nextText);
    live.partById.set(part.id, { ...existing, text: nextText });
    const mapped = textDeltaEvent(existing, deltaToEmit);
    if (mapped) live.onEvent(mapped);
    return;
  }
  live.partById.set(part.id, part);
  if (roleForPart(live, part) === "assistant") emitAssistantText(live, part);
}

/** Build a provider tool part from a native v2 tool event. */
function buildToolPart(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): OpenCodePart | null {
  const sessionID = stringField(properties, "sessionID");
  // `id` is the observed key; `callID` is defensive for builds that adopt
  // the v1 transcript spelling.
  const callID = stringField(properties, "id") ?? stringField(properties, "callID");
  if (!sessionID || !callID) return null;
  const existing = live.partById.get(callID);
  const existingState = existing?.state ?? {};
  const messageID =
    stringField(properties, "assistantMessageID") ?? existing?.messageID;
  const tool =
    stringField(properties, "name") ?? existing?.tool ?? "tool";
  const input =
    properties.input ?? existingState.input ?? {};
  const metadata = properties.metadata ?? existingState.metadata;
  let state: Record<string, unknown>;
  if (type === "session.tool.input.started") {
    state = { status: "pending", input: input ?? {} };
  } else if (type === "session.tool.called" || type === "session.tool.progress") {
    state = { status: "running", input: input ?? {}, metadata };
  } else if (type === "session.tool.success") {
    state = {
      status: "completed",
      input: input ?? {},
      output: openCodeV2ContentText(properties.content),
      metadata,
    };
  } else {
    state = {
      status: "error",
      input: input ?? {},
      output: openCodeV2ContentText(properties.content),
      metadata,
      error: properties.error,
    };
  }
  return {
    id: callID,
    messageID,
    type: "tool",
    callID,
    tool,
    state,
  };
}

/** Apply the HTTP transcript snapshot used after a stream reconnect. */
function applySnapshot(
  live: Live,
  properties: Record<string, unknown>,
): void {
  const messages = Array.isArray(properties.messages) ? properties.messages : [];
  for (const value of messages) {
    const message = asRecord(value);
    const info = message ? asRecord(message.info) : null;
    if (!message || !info) continue;
    const id = stringField(info, "id");
    const role = stringField(info, "role");
    const agent = stringField(info, "agent");
    const hidden = agent != null && KNOWN_HIDDEN_AGENTS.has(agent);
    if (id && (role === "user" || role === "assistant")) {
      live.messageRoleById.set(id, hidden ? "hidden" : role);
    }
    if (role === "assistant" && !hidden) emitContext(live, info);
    for (const value of Array.isArray(message.parts) ? message.parts : []) {
      const part = parsePart(value);
      if (!part) continue;
      live.partById.set(part.id, part);
      if (roleForPart(live, part) === "assistant") emitAssistantText(live, part);
      if (part.type === "tool") emitTool(live, part);
    }
  }
}

/**
 * A synchronous ancestry walk over the session map recorded from
 * `session.created` events. The HTTP lookup used elsewhere is async; event
 * routing needs a synchronous gate so unrelated sessions on the same server
 * never bank parts or message ids.
 */
function isTrackedChildSession(live: Live, sessionId: string): boolean {
  let ancestor: string | undefined = sessionId;
  const visited = new Set<string>();
  while (ancestor && !visited.has(ancestor)) {
    if (
      ancestor === live.openCodeSessionId ||
      live.subagentSessions.has(ancestor)
    )
      return true;
    visited.add(ancestor);
    ancestor = live.sessionParentById.get(ancestor);
  }
  return false;
}

/** Child-session text, tool and step events feed the parent's agent row. */
function handleSubagentV2(
  live: Live,
  sessionId: string,
  type: string,
  properties: Record<string, unknown>,
): void {
  if (!isTrackedChildSession(live, sessionId)) return;
  if (type === "session.snapshot") {
    const messages = Array.isArray(properties.messages)
      ? properties.messages
      : [];
    for (const value of messages) {
      const message = asRecord(value);
      const info = message ? asRecord(message.info) : null;
      if (!message || !info) continue;
      const id = stringField(info, "id");
      const role = stringField(info, "role");
      const agent = stringField(info, "agent");
      const hidden = agent != null && KNOWN_HIDDEN_AGENTS.has(agent);
      if (id && (role === "user" || role === "assistant")) {
        live.messageRoleById.set(id, hidden ? "hidden" : role);
      }
      for (const value of Array.isArray(message.parts) ? message.parts : []) {
        const part = parsePart(value);
        if (!part) continue;
        live.partById.set(part.id, part);
        mirrorSubagentPart(live, sessionId, part);
      }
    }
    return;
  }
  if (type.startsWith("session.step.")) {
    const info = messageInfoFromStep(live, type, properties);
    if (!info) return;
    const id = stringField(info, "id");
    const role = stringField(info, "role");
    const agent = stringField(info, "agent");
    const model = stringField(info, "modelID");
    if (
      role === "assistant" &&
      model &&
      !(agent && KNOWN_HIDDEN_AGENTS.has(agent)) &&
      live.sessionParentById.get(sessionId) === live.openCodeSessionId
    ) {
      live.subagentModels.set(sessionId, model);
      const callId = live.subagentSessions.get(sessionId);
      if (callId)
        live.onEvent({
          type: "tool.updated",
          callId,
          kind: "agent",
          agentModel: model,
        });
    }
    if (id && (role === "user" || role === "assistant")) {
      live.messageRoleById.set(
        id,
        agent && KNOWN_HIDDEN_AGENTS.has(agent) ? "hidden" : role,
      );
      for (const part of live.partById.values()) {
        if (part.messageID === id) mirrorSubagentPart(live, sessionId, part);
      }
    }
    return;
  }
  let part: OpenCodePart | null = null;
  if (TEXT_EVENT_TYPES.has(type)) {
    const delta = type.endsWith(".delta");
    const text = delta
      ? typeof properties.delta === "string"
        ? properties.delta
        : ""
      : type.endsWith(".ended")
        ? typeof properties.text === "string"
          ? properties.text
          : undefined
        : "";
    if (text === undefined) return;
    const next = openCodeV2TextPart(type, properties, text);
    if (!next) return;
    // Deltas arrive as fragments. The child's step row is one line that the
    // user reads while it streams, so it needs the accumulated text; storing
    // the fragment alone made the row swap to every new piece.
    part = delta
      ? { ...next, text: (live.partById.get(next.id)?.text ?? "") + text }
      : next;
  } else if (TOOL_EVENT_TYPES.has(type)) {
    part = buildToolPart(live, type, properties);
  }
  if (!part) return;
  live.partById.set(part.id, part);
  mirrorSubagentPart(live, sessionId, part);
}


/**
 * Reflect server-side session changes KernelCode did not author. A rename
 * forwards the new title, a move follows the session into its new directory,
 * and a deletion severs the visible binding so the next send starts a fresh
 * provider session instead of failing on a stale id.
 */
function applyExternalSessionChange(
  live: Live,
  type: string,
  properties: Record<string, unknown>,
): void {
  if (type === "session.model.selected" || type === "session.agent.selected") {
    const selection = openCodeSelectionConfig(type, properties);
    if (selection) live.onEvent({ type: "session.configChanged", ...selection });
    return;
  }
  if (type === "session.renamed") {
    const title = stringField(properties, "title");
    if (title) live.onEvent({ type: "session.infoChanged", title });
    return;
  }
  if (type === "session.moved") {
    const directory = stringField(asRecord(properties.location), "directory");
    if (!directory || sameDirectory(directory, live.cwd)) return;
    // Follow the move so the next turn resumes the same provider session in
    // its new directory instead of forking it back into the old folder.
    resumeByThread.set(live.threadId, {
      sessionId: live.openCodeSessionId,
      cwd: directory,
    });
    // The client scopes every route by directory. Update it in place: a new
    // client would lose the live SSE subscription and every pending
    // permission/form already routed through the old one.
    live.client.setDirectory(directory);
    live.cwd = directory;
    live.onEvent({ type: "session.infoChanged", directory });
    return;
  }
  if (type === "session.archived" || type === "session.unarchived") {
    // The archive state belongs to the server; another client changed it.
    live.onEvent({
      type: "session.infoChanged",
      archived: type === "session.archived",
    });
    return;
  }
  // session.deleted: the binding is severed on the server. Drop the cached
  // live so the next send starts a fresh provider session instead of 404ing
  // on a stale id. Teardown below can no longer find the detached live, so
  // release its timers and waiters here instead of leaking them.
  stopTurnWatchdog(live);
  if (live.inboxGraceTimer !== undefined) {
    clearTimeout(live.inboxGraceTimer);
    live.inboxGraceTimer = undefined;
  }
  // "settled" closes the local prompt without replying to a deleted session.
  for (const pending of live.approvals.values()) pending.resolve("settled");
  live.approvals.clear();
  for (const pending of live.questions.values())
    pending.resolve({ kind: "settled" });
  live.questions.clear();
  finishActiveTurn(live);
  liveByThread.delete(live.threadId);
  resumeByThread.delete(live.threadId);
  // Closing the stream must not double-report through the end-of-stream path.
  live.muteUpdates = true;
  live.onEvent({
    type: "session.providerLost",
    message: "The OpenCode session was deleted in another client.",
  });
  void stopOpenCodeSession(live.threadId).catch(() => undefined);
}

async function isDescendantSession(
  live: Live,
  sessionId: string,
): Promise<boolean> {
  const visited = new Set<string>();
  let current: string | undefined = sessionId;
  while (current && !visited.has(current)) {
    if (current === live.openCodeSessionId) return true;
    visited.add(current);
    if (!live.sessionParentById.has(current)) {
      // Resumed children may predate the SSE subscription. Resolve their
      // ancestry from the server instead of relying on session.created alone.
      const session = await live.client.getSession(current);
      rememberBounded(
        live.sessionParentById,
        current,
        session.parentID,
        MAX_TRACKED_PARENTS,
      );
    }
    current = live.sessionParentById.get(current);
  }
  return false;
}

export function openCodeAgentForTurn(input: {
  intent?: SendTurnInput["intent"];
  modelSettings?: Record<string, string>;
}): string | undefined {
  if (input.intent === "plan") return "plan";
  if (input.intent === "build") return "build";
  const configured = input.modelSettings?.agent?.trim();
  return configured && configured !== "plan" ? configured : "build";
}

/**
 * OpenCode reports tokens per assistant message but not the window, so the
 * window comes from the catalog entry for the model that produced it.
 */
function emitContext(live: Live, info: Record<string, unknown> | null): void {
  const used = contextUsedFromMessageInfo(info);
  const metrics = turnMetricsFromMessageInfo(info);
  const messageId = stringField(info, "id");
  if (metrics && messageId) {
    rememberBounded(
      live.turnMetricsByMessageId,
      messageId,
      metrics,
      MAX_TURN_METRICS,
    );
  }
  // An id-less reading cannot be cached, but it still belongs in this
  // aggregate: emitting it on its own would be overwritten by the cumulative
  // event below and lose its tokens.
  const contributions = [...live.turnMetricsByMessageId.values()];
  if (metrics && !messageId) contributions.push(metrics);
  const aggregate = contributions.reduce<TurnMetrics>(
    (total, current) => ({
      inputTokens: (total.inputTokens ?? 0) + (current.inputTokens ?? 0),
      outputTokens: (total.outputTokens ?? 0) + (current.outputTokens ?? 0),
      cacheReadTokens:
        (total.cacheReadTokens ?? 0) + (current.cacheReadTokens ?? 0),
      cacheWriteTokens:
        (total.cacheWriteTokens ?? 0) + (current.cacheWriteTokens ?? 0),
    }),
    {},
  );
  const aggregateInput =
    (aggregate.inputTokens ?? 0) +
    (aggregate.cacheReadTokens ?? 0) +
    (aggregate.cacheWriteTokens ?? 0);
  const hasAggregate = Object.values(aggregate).some(
    (value) => typeof value === "number" && value > 0,
  );
  if (hasAggregate) {
    aggregate.cacheHitPercent =
      aggregateInput > 0
        ? ((aggregate.cacheReadTokens ?? 0) / aggregateInput) * 100
        : undefined;
    live.onEvent({ type: "turn.metrics", ...aggregate });
  }
  if (used === undefined) return;
  const prompt = promptTokensFromMessageInfo(info);
  const messageSession = stringField(info, "sessionID");
  if (
    prompt !== undefined &&
    live.baselineTokens === undefined &&
    (!messageSession || messageSession === live.openCodeSessionId)
  ) {
    live.baselineTokens = prompt;
  }
  const { providerID, modelID } = messageModelIdentity(info);
  const window =
    providerID && modelID
      ? modelContextWindow(`opencode:${providerID}/${modelID}`)
      : undefined;
  const breakdown = contextBreakdownFromMessageInfo(info);
  const extras = contextExtrasFromMessageInfo(info);
  live.lastContextUsed = used;
  live.contextEpoch += 1;
  live.onEvent({
    type: "context",
    used,
    ...(breakdown
      ? {
          prompt: breakdown.prompt,
          cached: breakdown.cached,
          generated: breakdown.generated,
        }
      : {}),
    ...(extras ?? {}),
    ...(window ? { window } : {}),
  });
}

/**
 * A compaction replaces the history before `keepID` with the summary, but the
 * provider only reports the rebuilt prompt on the next turn. Estimate it now:
 * the session's first measured prompt, plus the summary, plus the kept tail,
 * using the same chars/4 rule OpenCode uses. The next assistant message
 * replaces the estimate with the measured value.
 */
function emitAssistantText(live: Live, part: OpenCodePart): void {
  const text = part.text;
  if (text === undefined) return;
  const previous = live.emittedTextByPartId.get(part.id);
  const { latestText, deltaToEmit } = mergeOpenCodeAssistantText(
    previous,
    text,
  );
  live.emittedTextByPartId.set(part.id, latestText);
  const mapped = textDeltaEvent(part, deltaToEmit);
  if (mapped) live.onEvent(mapped);
}

/**
 * Tool names harnesses use for a clarifying question; a settled question call
 * keeps the questions it asked and what the user answered, for the transcript.
 */
const QUESTION_TOOL = /^(question|ask_user_question|ask_question)$/i;

function emitTool(live: Live, part: OpenCodePart): void {
  const callId = part.callID ?? part.id;
  const tool = part.tool ?? "tool";
  const state = part.state ?? {};
  const status = typeof state.status === "string" ? state.status : "pending";
  const codeCall =
    tool === "execute"
      ? codeToolCallFromCode(asRecord(state.input)?.code)
      : undefined;
  const kind = codeCall?.kind ?? toolKindFromName(tool);
  const preview = previewFromToolPart(part);
  // Subagent calls carry no state.title; the description lives on the input.
  const input = asRecord(state.input);
  const agentTitle =
    kind === "agent" && input ? agentToolTitle(input, tool) : undefined;
  const agentType =
    kind === "agent" && input ? agentInputType(input) : undefined;
  const composed = codeCall
    ? codeCall.title
    : composeToolTitle({
        kind,
        title: (typeof state.title === "string" && state.title) || tool,
        command: extractShellCommand(state.input),
        skill: extractToolSkillName(tool, state.input),
        path: preview?.path,
        query: preview?.query,
        previewKind: preview?.kind,
      });
  const title =
    agentTitle ??
    (composed ||
      (typeof state.title === "string" && state.title) ||
      tool);
  const detail = detailFromToolPart(part);
  const tasks = taskListFromToolInput(tool, state.input);
  if (tasks) live.onEvent({ type: "tasks.updated", items: tasks });
  if (status === "pending") {
    live.onEvent({
      type: "tool.started",
      callId,
      title,
      kind,
      status: "pending",
      preview,
      ...(agentType ? { agentType } : {}),
    });
    if (kind === "agent") trackSubagentRow(live, callId, part);
    return;
  }
  const question = QUESTION_TOOL.test(tool)
    ? settledQuestion(questionsFromUnknown(state.input), state.output)
    : undefined;
  live.onEvent({
    type: status === "pending" ? "tool.started" : "tool.updated",
    callId,
    title,
    kind,
    status:
      status === "error"
        ? "failed"
        : status === "completed"
          ? "completed"
          : status,
    detail:
      detail ??
      (status === "error"
        ? kind === "agent"
          ? harnessMessage("harness.subagent_failed")
          : harnessMessage("harness.tool_failed")
        : undefined),
    ...(question ? { question } : {}),
    preview,
    ...(agentType ? { agentType } : {}),
  });
  // Bind after creating the parent block: replayed steps need an owner.
  if (kind === "agent") trackSubagentRow(live, callId, part);
}

/** How many parts an unidentified child may bank before its row is known. */
const MAX_PENDING_SUBAGENT = 64;

/**
 * Task metadata names the child session. Arrival order is not an identity:
 * concurrent tasks can create their sessions in any order.
 */
function trackSubagentRow(
  live: Live,
  callId: string,
  part: OpenCodePart,
): void {
  const named = openCodeChildSessionId(part);
  if (named && named !== live.openCodeSessionId) {
    bindSubagentSession(live, named, callId);
  }
}

function bindSubagentSession(
  live: Live,
  sessionId: string,
  callId: string,
): void {
  if (live.subagentSessions.get(sessionId) === callId) return;
  live.subagentSessions.set(sessionId, callId);
  const model = live.subagentModels.get(sessionId);
  if (model)
    live.onEvent({
      type: "tool.updated",
      callId,
      kind: "agent",
      agentModel: model,
    });
  const backlog = live.pendingSubagent.get(sessionId);
  live.pendingSubagent.delete(sessionId);
  for (const part of backlog ?? [])
    emitSubagentStep(live, callId, sessionId, part);
}

/**
 * One thing a subagent did, mirrored onto its row. Until the child's session
 * is tied to a row the part is kept, because a task's opening moves arrive
 * before OpenCode reports the session it created for them.
 */
function mirrorSubagentPart(
  live: Live,
  sessionId: string,
  part: OpenCodePart,
): void {
  const callId = live.subagentSessions.get(sessionId);
  if (callId) {
    emitSubagentStep(live, callId, sessionId, part);
    return;
  }
  if (part.type !== "tool" && part.type !== "text" && part.type !== "reasoning")
    return;
  const backlog = live.pendingSubagent.get(sessionId) ?? [];
  const index = backlog.findIndex((entry) => entry.id === part.id);
  if (index >= 0) backlog[index] = part;
  else backlog.push(part);
  if (backlog.length > MAX_PENDING_SUBAGENT) backlog.shift();
  if (!live.pendingSubagent.has(sessionId) && live.pendingSubagent.size >= 32) {
    const oldest = live.pendingSubagent.keys().next().value;
    if (oldest !== undefined) live.pendingSubagent.delete(oldest);
  }
  live.pendingSubagent.set(sessionId, backlog);
}

function emitSubagentStep(
  live: Live,
  callId: string,
  sessionId: string,
  part: OpenCodePart,
): void {
  if (part.messageID && !live.messageRoleById.has(part.messageID)) return;
  if (roleForPart(live, part) !== "assistant") return;
  if (part.type === "text" || part.type === "reasoning") {
    const text = part.text?.trim();
    if (!text) return;
    live.onEvent({
      type: "agent.step",
      callId,
      stepId: `${sessionId}:${part.id}`,
      kind: part.type === "reasoning" ? "reasoning" : "message",
      text,
    });
    return;
  }
  if (part.type !== "tool") return;
  const tool = part.tool ?? "tool";
  const state = part.state ?? {};
  const status = typeof state.status === "string" ? state.status : "pending";
  const codeCall =
    tool === "execute"
      ? codeToolCallFromCode(asRecord(state.input)?.code)
      : undefined;
  const kind = codeCall?.kind ?? toolKindFromName(tool);
  const preview = previewFromToolPart(part);
  // Subagent calls carry no state.title; the description lives on the input.
  const input = asRecord(state.input);
  const agentTitle =
    kind === "agent" && input ? agentToolTitle(input, tool) : undefined;
  const composed = codeCall
    ? codeCall.title
    : composeToolTitle({
        kind,
        title: (typeof state.title === "string" && state.title) || tool,
        command: extractShellCommand(state.input),
        skill: extractToolSkillName(tool, state.input),
        path: preview?.path,
        query: preview?.query,
        previewKind: preview?.kind,
      });
  const title =
    agentTitle ??
    (composed ||
      (typeof state.title === "string" && state.title) ||
      tool);
  const failed = status === "error";
  live.onEvent({
    type: "agent.step",
    callId,
    stepId: `${sessionId}:${part.callID ?? part.id}`,
    kind: "tool",
    text: title,
    toolKind: kind,
    status: failed
      ? "failed"
      : status === "completed"
        ? "completed"
        : "in_progress",
    // Only a failure earns detail; a preview's output is never shown here.
    ...(failed ? { detail: detailFromToolPart(part) } : {}),
    ...(preview ? { preview } : {}),
  });
  if (kind === "agent") trackSubagentRow(live, callId, part);
}

/**
 * Close a pending approval because the server confirmed it was answered
 * elsewhere. No POST is sent: the request no longer exists.
 */
function settlePendingApproval(live: Live, requestID: string): void {
  for (const pending of live.approvals.values()) {
    if (pending.id === requestID) {
      pending.resolve("settled");
      return;
    }
  }
}

/** Same for a form answered by another client. */
function settlePendingQuestion(live: Live, formID: string): void {
  for (const pending of live.questions.values()) {
    if (pending.id === formID) {
      pending.resolve({ kind: "settled" });
      return;
    }
  }
}

async function waitApproval(
  live: Live,
  uiId: number,
  id: string,
): Promise<void> {
  const decision = await new Promise<ApprovalDecision | "settled">((resolve) => {
    live.approvals.set(uiId, { id, resolve });
  });
  live.approvals.delete(uiId);
  if (decision === "settled") {
    // The server already confirmed the answer (`permission.replied`), so
    // posting again would 404 PermissionNotFoundError.
    live.onEvent({
      type: "approval.resolved",
      requestId: uiId,
      decision: "cancelled",
    });
    return;
  }
  live.onEvent({ type: "approval.resolved", requestId: uiId, decision });
  await live.client.replyPermission(id, toOpenCodePermissionReply(decision));
}

async function waitQuestion(
  live: Live,
  uiId: number,
  id: string,
  questions: UserQuestion[],
): Promise<void> {
  const reply = await new Promise<UserQuestionReply | { kind: "settled" }>(
    (resolve) => {
      live.questions.set(uiId, { id, questions, resolve });
    },
  );
  live.questions.delete(uiId);
  if (reply.kind === "settled") {
    // `form.replied` already proved the form is settled; replying or
    // deleting it again would 409 FormAlreadySettledError.
    live.onEvent({
      type: "question.resolved",
      requestId: uiId,
      decision: "cancelled",
    });
    showNextQuestion(live);
    return;
  }
  live.onEvent({
    type: "question.resolved",
    requestId: uiId,
    decision: reply.kind,
  });
  showNextQuestion(live);
  if (reply.kind !== "answered") {
    await live.client.rejectQuestion(id);
    return;
  }
  const answers = questions.map((question) =>
    selectedAnswerLabels(question, reply),
  );
  await live.client.replyQuestion(id, answers);
}

function showNextQuestion(live: Live): void {
  if (live.muteUpdates || live.cancelled) return;
  if (
    live.visibleQuestionId !== null &&
    live.questions.has(live.visibleQuestionId)
  )
    return;
  const next = live.questions.entries().next().value;
  live.visibleQuestionId = next?.[0] ?? null;
  if (!next) return;
  const [requestId, { questions }] = next;
  live.onEvent({
    type: "question.asked",
    requestId,
    title: questionPromptTitle(questions) || "OpenCode question",
    questions,
  });
}

function stopTurnWatchdog(live: Live): void {
  if (live.turnWatchdog !== undefined) {
    clearInterval(live.turnWatchdog);
    live.turnWatchdog = undefined;
  }
}

/**
 * Fail a turn that has gone silent instead of leaving `busy` latched forever.
 * The check is activity-based, so a long but live tool call does not trip it.
 */
function armTurnWatchdog(live: Live, isCurrent: () => boolean): void {
  stopTurnWatchdog(live);
  live.lastEventAt = Date.now();
  live.turnWatchdog = setInterval(() => {
    if (!isCurrent()) {
      stopTurnWatchdog(live);
      return;
    }
    if (Date.now() - live.lastEventAt < TURN_STALL_MS) return;
    stopTurnWatchdog(live);
    live.turnFailed?.(
      new Error("OpenCode turn stalled: no stream activity"),
    );
  }, TURN_STALL_CHECK_MS);
}

function finishActiveTurn(live: Live, extraEvents: HarnessEvent[] = []): void {
  stopTurnWatchdog(live);
  live.turnEndPending = false;
  live.activeTurn = false;
  for (const event of extraEvents) live.onEvent(event);
  const done = live.turnDone;
  const failed = live.turnFailed;
  live.turnDone = null;
  live.turnFailed = null;
  if (done) {
    done();
    return;
  }
  if (!failed) live.turnEndPending = true;
}

function settlePendingTurn(live: Live): void {
  if (!live.turnEndPending || !live.turnDone) return;
  finishActiveTurn(live);
}

function parsePart(value: unknown): OpenCodePart | null {
  const rec = asRecord(value);
  const id = stringField(rec, "id");
  const type = stringField(rec, "type");
  if (!rec || !id || !type) return null;
  const rawTime = asRecord(rec.time);
  const start = rawTime?.start;
  const end = rawTime?.end;
  const time = rawTime
    ? {
        ...(typeof start === "number" && Number.isFinite(start)
          ? { start }
          : {}),
        ...(typeof end === "number" && Number.isFinite(end) ? { end } : {}),
      }
    : undefined;
  return {
    id,
    type,
    messageID: stringField(rec, "messageID"),
    callID: stringField(rec, "callID"),
    tool: stringField(rec, "tool"),
    text: typeof rec.text === "string" ? rec.text : undefined,
    time,
    state: asRecord(rec.state) ?? undefined,
  };
}

function roleForPart(
  live: Live,
  part: Pick<OpenCodePart, "messageID" | "type">,
): "assistant" | "user" | "hidden" | undefined {
  if (part.messageID) {
    const known = live.messageRoleById.get(part.messageID);
    if (known) return known;
  }
  return part.type === "tool" ||
    part.type === "text" ||
    part.type === "reasoning"
    ? "assistant"
    : undefined;
}

function isHttpNotFound(error: unknown): boolean {
  return error instanceof OpenCodeHttpError && error.status === 404;
}

/**
 * A rejected native file remains in OpenCode's durable history and can make
 * every later prompt fail while converting that history for the provider.
 * Revert the original attachment turn before resuming; OpenCode removes the
 * reverted tail when the next prompt starts.
 */
/**
 * The user message that introduced the attachment an assistant rejected.
 * 2.1.4 links it with `parentID`; 2.3.2 typed messages do not carry that
 * field, so the latest user message before the failed assistant is used.
 */
export function unsupportedFileTurnToRevert(
  messages: OpenCodeMessage[],
): string | undefined {
  if (!Array.isArray(messages)) return undefined;
  const byId = new Map<string, OpenCodeMessage>();
  for (const message of messages) {
    const id = stringField(asRecord(message.info), "id");
    if (id) byId.set(id, message);
  }
  const failures: Array<{ messageID: string; created: number }> = [];
  let lastUserID: string | undefined;
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    const info = asRecord(message.info);
    const role = stringField(info, "role");
    const id = stringField(info, "id");
    if (role === "user") {
      lastUserID = id;
      continue;
    }
    if (role !== "assistant") continue;
    const mime = unsupportedFileMediaType(info?.error);
    if (!mime) continue;
    const parentID = stringField(info, "parentID") ?? lastUserID;
    if (!parentID) continue;
    const parent = byId.get(parentID);
    const hasRejectedFile = (parent?.parts ?? []).some((part) => {
      const record = asRecord(part);
      return (
        stringField(record, "type") === "file" &&
        stringField(record, "mime")?.toLowerCase() === mime
      );
    });
    if (!hasRejectedFile) continue;
    const time = asRecord(info?.time)?.created;
    if (typeof time !== "number") continue;
    failures.push({ messageID: parentID, created: time });
  }
  const first = failures
    .filter(({ created }) =>
      messages.every((message) => {
        const info = asRecord(message.info);
        if (stringField(info, "role") !== "assistant" || info?.error) {
          return true;
        }
        const time = asRecord(info?.time)?.created;
        return typeof time !== "number" || time <= created;
      }),
    )
    .sort((left, right) => left.created - right.created)[0];
  return first?.messageID;
}

async function repairUnsupportedFileTurn(
  client: OpenCodeClient,
  sessionID: string,
): Promise<void> {
  const messages = await client.getMessages(sessionID);
  const messageID = unsupportedFileTurnToRevert(messages);
  if (messageID) await client.revertSession(sessionID, messageID);
}

function unsupportedFileMediaType(error: unknown): string | undefined {
  const message = sessionErrorMessage(error);
  if (!/functionality not supported/i.test(message)) return undefined;
  return message
    .match(/file part media type\s+([^\s'"`]+)/i)?.[1]
    ?.toLowerCase();
}

async function assertOpenCodeVersion(path: string, cwd: string): Promise<void> {
  const output = await execChild(path, ["--version"], cwd, "opencode").catch(
    () => "",
  );
  assertSupportedOpenCodeVersion(parseOpenCodeVersion(output));
}

/** Exported for tests. */
export function __openCodeTestReset(): void {
  liveByThread.clear();
  resumeByThread.clear();
  cancelledThreads.clear();
  unsubmittedTurns.clear();
}
