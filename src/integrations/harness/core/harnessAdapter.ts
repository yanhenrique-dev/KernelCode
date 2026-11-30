import type {
  HarnessId,
  RuntimeMode,
  TaskListMeta,
  TurnIntent,
} from "../../../features/sessions/model/session";
import type { GeneratedSessionTitle } from "../../../features/sessions/model/sessionTitle";
import type { AgentModel } from "../../../features/sessions/model/modelTypes";
import type { PrContent } from "../../../features/source-control/model/gitText";
import type { UserQuestionReply } from "../../../features/sessions/model/userQuestion";
import type { NativeCommandProvider } from "./nativeCommands";
import type {
  ApprovalDecision,
  CompactContextInput,
  HarnessEvent,
  QueueTurnInput,
  QueueTurnPreflight,
  ProviderConfigEntry,
  ProviderPlugin,
  RewindLastTurnInput,
  RewindLastTurnResult,
  SavedPermission,
  SendTurnInput,
  SteerTurnInput,
} from "./types";

/**
 * The adapter contract and its global store. Nothing here schedules work or
 * touches app state: dispatch, queueing and parking own those policies.
 */
export type RunCommandInput = {
  sessionId: string;
  cwd: string;
  model: string;
  modelSettings?: Record<string, string>;
  runtimeMode: RuntimeMode;
  command: { name: string; text?: string };
  onEvent: (event: HarnessEvent) => void;
};

export type TitleInput = {
  sessionId: string;
  cwd: string;
  message: string;
  providerAccountId?: string;
};

/** One-shot, isolated text generation shared by titles and side questions. */
export type TextPromptInput = {
  cwd: string;
  providerAccountId?: string;
  model?: string;
  modelSettings?: Record<string, string>;
  ephemeral?: boolean;
  threadId?: string;
  onThreadId?: (threadId: string) => void;
  intent?: TurnIntent;
  prompt: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onEvent?: (event: HarnessEvent) => void;
};

export type HarnessAdapter = {
  id: HarnessId;
  /** True when this adapter can run live turns. */
  live: boolean;
  /** False when the harness cannot accept a follow-up while a turn is running. Default: same as live. */
  canSteer?: boolean;
  commands?: NativeCommandProvider;
  sendTurn(input: SendTurnInput): Promise<void>;
  /** Run a native command that does not start a user turn (goal controls). */
  runCommand?(input: RunCommandInput): Promise<void>;
  /** Trigger provider-owned compaction outside KernelCode's normal user-turn path. */
  compactContext?(input: CompactContextInput): Promise<void>;
  /** Rewind provider state so the last user turn can be replaced. */
  rewindLastTurn?(input: RewindLastTurnInput): Promise<RewindLastTurnResult>;
  steerTurn(input: SteerTurnInput): Promise<void>;
  cancelTurn(sessionId: string): Promise<void>;
  respondApproval(
    sessionId: string,
    requestId: number,
    decision: ApprovalDecision,
  ): void;
  respondQuestion?(
    sessionId: string,
    requestId: number,
    reply: UserQuestionReply,
  ): void;
  /** Keep a timed question open once the user starts answering it. */
  keepQuestionOpen?(sessionId: string, requestId: number): void;
  /** Kill the child but keep resume state for later rebind. */
  stopSession(sessionId: string): Promise<void>;
  /**
   * Drop the live without aborting server work (idle park). A provider that
   * can run turns the app did not start needs this; defaults to stopSession.
   */
  parkSession?(sessionId: string): Promise<void>;
  /** Keep the session warm while the server still has work for it. */
  hasBackgroundWork?(sessionId: string): boolean;
  /** Drop resume state and kill the child (delete, harness switch, idle detach). */
  forgetSession(sessionId: string): Promise<void>;
  /** Remove provider-side files for a disposable session (catalog probe, ephemeral run). */
  discardSession?(sessionId: string): Promise<void>;
  /**
   * Delete the thread's session on the provider itself, so an app-level delete
   * does not leave it behind on the server. Resolves false when the session was
   * never sent to a provider; throws when the provider refuses or is down.
   */
  deleteProviderSession?(input: {
    sessionId: string;
    providerSessionId: string;
    cwd: string;
  }): Promise<boolean>;
  /**
   * Rename the thread's session on the provider itself, so a KernelCode rename
   * is visible wherever the provider shows its own session list. Resolves false
   * when the thread never reached a provider; throws when the provider refuses
   * or is down.
   */
  renameProviderSession?(input: {
    sessionId: string;
    providerSessionId: string;
    cwd: string;
    title: string;
  }): Promise<boolean>;
  /**
   * Archive the thread's session on the provider itself, so the archived
   * state is the same everywhere the provider shows its session list. Resolves
   * false when the thread never reached a provider; throws when the provider
   * refuses or is down.
   */
  archiveProviderSession?(input: {
    sessionId: string;
    providerSessionId: string;
    cwd: string;
    archived: boolean;
  }): Promise<boolean>;
  /**
   * The permission rules the provider stores for "allow always" answers, and
   * the way to drop one of them.
   */
  listSavedPermissions?(input: { cwd: string }): Promise<SavedPermission[]>;
  removeSavedPermission?(input: { cwd: string; id: string }): Promise<void>;
  /**
   * The config the provider reads for a directory, in precedence order, and
   * the plugins it loaded for it.
   */
  listConfig?(input: { cwd: string }): Promise<ProviderConfigEntry[]>;
  listPlugins?(input: { cwd: string }): Promise<ProviderPlugin[]>;
  checkPluginUpdates?(input: {
    cwd: string;
    target?: string;
  }): Promise<ProviderPlugin[]>;
  updatePlugins?(input: { cwd: string; targets: string[] }): Promise<void>;
  /**
   * Synchronous preflight for the provider's own prompt queue: the live
   * process must still run this cwd, model route, effort and access preset.
   */
  canQueueTurn?(input: QueueTurnPreflight): boolean;
  /**
   * Admit a follow-up into the provider's prompt queue without waiting for
   * the running turn. The provider owns the queue and the turn that consumes
   * it; admission has no per-prompt result.
   */
  queueTurn?(input: QueueTurnInput): Promise<string>;
  /**
   * Apply an access mode to a live provider that owns the setting, without
   * opening a turn. Resolves false when no live process can take it.
   */
  applyRuntimeMode?(input: {
    sessionId: string;
    runtimeMode: RuntimeMode;
  }): Promise<boolean>;
  /** Seed resume state from a restored KernelCode session. */
  bindSession(
    threadId: string,
    providerSessionId: string,
    cwd: string,
    providerAccountId?: string,
  ): void;
  /**
   * Validate a restored binding against the running provider, without
   * starting one. Only a decisive "missing" may clear a binding; the result
   * of any optional method absence is a skipped check, never a clear.
   */
  reconcileSession?(input: {
    sessionId: string;
    providerSessionId: string;
    cwd: string;
  }): Promise<{
    state: "alive" | "missing" | "offline";
    active: boolean;
  }>;
  /** Seed provider task state from a restored session's persisted panels. */
  restoreTaskLists?(threadId: string, lists: TaskListMeta[]): void;
  /** Read the model catalog without touching app state. */
  loadCatalog?(): Promise<{ models: AgentModel[]; defaultId?: string }>;
  /** Optional LLM tab title for the first turn. */
  generateTitle?(input: TitleInput): Promise<GeneratedSessionTitle | null>;
  /** Optional LLM commit message from staged changes. */
  generateCommitMessage?(
    cwd: string,
    signal?: AbortSignal,
    paths?: readonly string[],
  ): Promise<string>;
  /** Optional LLM pull request title/body from branch diff context. */
  generatePrContent?(
    cwd: string,
  ): Promise<(PrContent & { base: string; head: string }) | null>;
  /** Optional LLM branch name from a user message. */
  generateBranchName?(cwd: string, message: string): Promise<string | null>;
  /** Optional warmup for text-generation backends. */
  warmupText?(cwd: string): Promise<void>;
  /** Run an isolated, read-only prompt without mutating the main session. */
  runTextPrompt?(input: TextPromptInput): Promise<string>;
  /** Stop an isolated text-generation backend. */
  stopTextPrompt?(): Promise<void>;
};

const adapters = new Map<HarnessId, HarnessAdapter>();

/** Test seam. */
export function resetHarnessRegistryForTests(): void {
  adapters.clear();
}

export function registerHarness(adapter: HarnessAdapter): void {
  adapters.set(adapter.id, adapter);
}

export function getHarness(id: HarnessId): HarnessAdapter | undefined {
  return adapters.get(id);
}

export function requireHarness(id: HarnessId): HarnessAdapter {
  const adapter = adapters.get(id);
  if (!adapter) {
    throw new Error(`No harness adapter registered for "${id}"`);
  }
  return adapter;
}

export function isLiveHarness(id: HarnessId): boolean {
  return adapters.get(id)?.live === true;
}

export function listHarnesses(): HarnessAdapter[] {
  return [...adapters.values()];
}
