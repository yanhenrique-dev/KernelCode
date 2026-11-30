import {
  closeHarnessSse,
  harnessHttp,
  openHarnessSse,
  watchSse,
  type SseEndContext,
} from "../../core/child";
import {
  listFromResponse,
  parseCommands,
  parseMcpServers,
  parsePlugins,
  parseShell,
  parseShellList,
  parseSkills,
} from "./opencodeClientParsers";
import { harnessMessage } from "../../core/messages";
import {
  asRecord,
  rememberBounded,
  sameDirectory,
  stringField,
  toOpenCodeV2PermissionRules,
  type OpenCodePermissionRule,
} from "./opencodeProtocol";
import {
  IGNORED_EVENT_TYPES,
  openCodeV2ContentText,
  parseOpenCodeV2Frame,
  SSE_FILTER_EVENT_TYPES,
} from "./opencodeV2Events";
import { loadOpenCodeSseFilter } from "../../../../features/settings/model/prefs";
import type { SavedPermission } from "../../core/types";

import { logDebug } from "../../../../shared/lib/log";

export class OpenCodeHttpError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown, message: string) {
    super(message);
    this.name = status === 404 ? "NotFoundError" : "OpenCodeHttpError";
    this.status = status;
    this.body = body;
  }
}

export type OpenCodeSession = {
  id: string;
  parentID?: string;
  directory?: string;
  title?: string;
};

export type OpenCodePromptPart =
  | { type: "text"; text: string }
  | { type: "file"; mime: string; filename: string; url: string };

/** Backoff between reopens of a dropped event stream. */
const SSE_RECONNECT_DELAYS_MS = [0, 250, 500, 1_000, 2_000];

/**
 * The filter's `types` list is static; build it once instead of allocating a
 * URLSearchParams and appending every type on each stream subscription.
 */
const SSE_FILTER_QUERY = SSE_FILTER_EVENT_TYPES.reduce((params, type) => {
  params.append("types", type);
  return params;
}, new URLSearchParams()).toString();

/** Largest page the message route accepts. */
const MESSAGE_PAGE_SIZE = 200;

/** Bound a cursor walk so a broken server cannot loop forever. */
const MESSAGE_MAX_PAGES = 100;

type OpenCodeRequestOptions = {
  body?: unknown;
  query?: Record<string, string>;
  timeoutMs?: number;
};

/** Per-stream reconnect bookkeeping. */
type SseSupervisor = {
  attempts: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  stopped: boolean;
};

/** Reconnect supervisors of the open streams, keyed by KernelCode session. */
const sseSupervisors = new Map<string, SseSupervisor>();

/**
 * State the provider needs reconciled after a dropped stream reopens. The
 * client owns the HTTP reads and the wire-to-event mapping; the provider owns
 * the live turn and the subagent ancestry.
 */
export type OpenCodeResyncOptions = {
  /** The OpenCode session bound to this stream. */
  sessionID: string;
  /** True while an admitted prompt waits for a terminal event. */
  turnPending: () => boolean;
  /** The awaited inbox id, re-emitted so a resynced terminal can settle it. */
  awaitedInboxID?: () => string | undefined;
  /** True for the bound session and its subagent descendants. */
  ownsSession: (sessionID: string) => Promise<boolean>;
};

/** Cancels a pending reconnect, so a stopped session opens no new stream. */
export function stopOpenCodeSseSupervisor(sessionId: string): void {
  const supervisor = sseSupervisors.get(sessionId);
  if (!supervisor) return;
  supervisor.stopped = true;
  if (supervisor.timer) clearTimeout(supervisor.timer);
  sseSupervisors.delete(sessionId);
}

/** A skill attached to a v2 prompt; the server loads its body by id. */
export type OpenCodeSkillAttachment = {
  id: string;
};

/** Inputs shared by the two prompt admission variants. */
export type PromptAdmissionInput = {
  sessionID: string;
  model: { providerID: string; modelID: string };
  agent?: string;
  variant?: string;
  parts: OpenCodePromptPart[];
  skills?: OpenCodeSkillAttachment[];
};

export type OpenCodeMessage = {
  info?: Record<string, unknown>;
  parts?: unknown[];
};

/** A config directory or document, in the order the server reads them. */
export type OpenCodeConfigEntry =
  | { type: "directory"; path: string }
  | { type: "document"; path: string; info: Record<string, unknown> };

/** A plugin the server loaded, with where it came from and its state. */
export type OpenCodePlugin = {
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

/** A slash command the server owns: built-in or read from its config. */
export type OpenCodeCommand = {
  name: string;
  description?: string;
};

/** A skill the server registered for this directory. */
export type OpenCodeSkill = {
  id: string;
  name: string;
  description: string;
  path: string;
};

/** A shell command the server started, running or already exited. */
export type OpenCodeShell = {
  id: string;
  status: "running" | "exited" | "timeout" | "killed" | string;
  command: string;
  cwd?: string;
  exit?: number;
  signal?: string;
  startedAt?: number;
  completedAt?: number;
};

/** Bound the confirmation history so long sessions cannot grow it forever. */
function rememberSettled(set: Set<string>, id: string) {
  set.add(id);
  if (set.size <= 512) return;
  const oldest = set.values().next().value;
  if (oldest !== undefined) set.delete(oldest);
}

/** A configured MCP server and the state the server reports for it. */
export type OpenCodeMcpServer = {
  name: string;
  /** connected, pending, disabled, failed or needs_auth. */
  status: string;
  error?: string;
  title?: string;
};

export class OpenCodeClient {
  private readonly permissionSessions = new Map<string, string>();
  /** IDs the server confirmed settled while this client still had them. */
  private readonly settledPermissions = new Set<string>();
  private readonly settledForms = new Set<string>();
  /** `provider/model` -> variants the server reports. Loaded at most once. */
  private modelVariants: Map<string, Set<string>> | null = null;
  private readonly forms = new Map<
    string,
    {
      sessionID: string;
      fields: Array<{
        key: string;
        type?: string;
        optionValues: Map<string, string>;
      }>;
    }
  >();
  /** Per-stream resync used after resume; present while the stream lives. */
  private readonly resyncers = new Map<string, () => Promise<void>>();

  constructor(
    readonly baseUrl: string,
    private currentDirectory: string,
  ) {}

  /** Follow an external session move without dropping the live stream or the
   * pending permission/form maps that stream populated. */
  setDirectory(directory: string): void {
    this.currentDirectory = directory;
  }

  get directory(): string {
    return this.currentDirectory;
  }

  /**
   * A stream that ends without an error is a dropped connection, not a dead
   * service: the supervisor reopens it, so an active turn keeps running. An
   * error means the connect itself failed and the service is gone.
   */

  async getSession(sessionID: string): Promise<OpenCodeSession> {
    return normalizeSession(
      await this.request<OpenCodeSession>(
        "GET",
        this.path(`/session/${enc(sessionID)}`),
      ),
    );
  }

  /**
   * Session ids the running server reports as still executing. The map keys
   * of `GET /api/session/active`; an empty `{data:{}}` answers "none running".
   */
  async listActiveSessions(): Promise<string[]> {
    const response = await this.request<unknown>(
      "GET",
      this.path("/session/active"),
    );
    const data = asRecord(response);
    return data ? Object.keys(data) : [];
  }

  /**
   * The session timeline, oldest first by default. v2 paginates this route with
   * a cursor and returns the newest page when `order` is omitted. Reading only
   * the first page in server order looked like the whole transcript and rebuilt
   * old turns after a reconnect; the order and every page are requested here.
   *
   * `order: "desc"` and `maxMessages` are for tail readers such as the current
   * turn and shell history. They stop after the requested number of messages
   * instead of walking the whole session on every poll.
   */
  async getMessages(
    sessionID: string,
    options: { order?: "asc" | "desc"; maxMessages?: number } = {},
  ): Promise<OpenCodeMessage[]> {
    const order = options.order ?? "asc";
    const maxMessages = options.maxMessages;
    if (maxMessages !== undefined && maxMessages <= 0) return [];
    const messages: unknown[] = [];
    let legacy: unknown[] | undefined;
    const seenCursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < MESSAGE_MAX_PAGES; page += 1) {
      const remaining =
        maxMessages === undefined
          ? MESSAGE_PAGE_SIZE
          : Math.max(0, maxMessages - messages.length);
      if (remaining === 0) break;
      const query: Record<string, string> = {
        limit: String(Math.min(MESSAGE_PAGE_SIZE, remaining)),
      };
      // A cursor already carries the order; sending both is rejected by v2.
      if (cursor) query.cursor = cursor;
      else query.order = order;
      const response = await this.requestJson(
        "GET",
        this.path(`/session/${enc(sessionID)}/message`),
        { query },
      );
      // 2.1.x answered with the bare array; v2 wraps it with the cursor.
      if (Array.isArray(response)) {
        legacy = response;
        break;
      }
      const record = asRecord(response);
      const data = Array.isArray(record?.data) ? record.data : [];
      const next = stringField(asRecord(record?.cursor), "next");
      // A repeated cursor means the server did not advance; dropping the page
      // avoids duplicating it in a resync snapshot.
      if (next && seenCursors.has(next)) break;
      messages.push(...data.slice(0, remaining));
      if (maxMessages !== undefined && messages.length >= maxMessages) break;
      if (!next || data.length === 0) break;
      seenCursors.add(next);
      cursor = next;
      if (page === MESSAGE_MAX_PAGES - 1) {
        logDebug("opencode message timeline truncated", {
          sessionID,
          pages: MESSAGE_MAX_PAGES,
        });
        break;
      }
    }
    if (legacy) {
      const ordered = order === "desc" ? [...legacy].reverse() : legacy;
      const selected =
        maxMessages === undefined ? ordered : ordered.slice(0, maxMessages);
      return selected.map(normalizeV2Message);
    }
    return messages.slice(0, maxMessages).map(normalizeV2Message);
  }

  async createSession(input: {
    title?: string;
    permission?: unknown;
  }): Promise<OpenCodeSession> {
    // The caller types this as unknown; a non-array must not reach the v2
    // permission translator as if it were a rule list.
    const permission = Array.isArray(input.permission)
      ? (input.permission as OpenCodePermissionRule[])
      : undefined;
    return normalizeSession(
      await this.request<OpenCodeSession>("POST", this.path("/session"), {
        body: {
          ...(input.title ? { title: input.title } : {}),
          location: { directory: this.directory },
          ...(permission
            ? { permissions: toOpenCodeV2PermissionRules(permission) }
            : {}),
        },
      }),
    );
  }

  async updateSession(
    sessionID: string,
    body: Record<string, unknown>,
  ): Promise<void> {
    const normalizedBody = Array.isArray(body.permission)
      ? {
          ...body,
          permission: undefined,
          permissions: toOpenCodeV2PermissionRules(
            body.permission as OpenCodePermissionRule[],
          ),
        }
      : body;
    // 2.3.2 answers 204; there is no session document to normalize.
    await this.request<unknown>(
      "PATCH",
      this.path(`/session/${enc(sessionID)}`),
      {
        body: normalizedBody,
      },
    );
  }

  /**
   * Copy a session into `directory`. Forks stay in the source folder until
   * moved, so the move is confirmed before the fork is handed out; a fork that
   * cannot be moved is deleted rather than left behind in the wrong folder.
   */
  async forkSession(
    sessionID: string,
    directory: string,
  ): Promise<OpenCodeSession> {
    const forked = normalizeSession(
      await this.request<OpenCodeSession>(
        "POST",
        this.path(`/session/${enc(sessionID)}/fork`),
        { body: {} },
      ),
    );
    try {
      await this.request<unknown>(
        "POST",
        this.path(`/session/${enc(forked.id)}/move`),
        { body: { directory, delivery: "queue" } },
      );
      const moved = await this.getSession(forked.id);
      if (!moved.directory || !sameDirectory(moved.directory, directory)) {
        throw new Error(
          `OpenCode did not move the forked session to ${directory}`,
        );
      }
      return moved;
    } catch (error) {
      // The original failure is what the caller needs; cleanup is best-effort.
      await this.deleteSession(forked.id).catch(() => undefined);
      throw error;
    }
  }

  async abortSession(sessionID: string): Promise<void> {
    try {
      await this.request<unknown>(
        "POST",
        this.path(`/session/${enc(sessionID)}/interrupt`),
        { query: { resume: "false" } },
      );
    } catch (error) {
      // A 404 means the session is already gone; there is nothing to stop.
      if (error instanceof OpenCodeHttpError && error.status === 404) return;
      throw error;
    }
  }

  /** Drop a throwaway session. Interrupt only stops the run. */
  async deleteSession(sessionID: string): Promise<void> {
    try {
      await this.request<unknown>(
        "DELETE",
        this.path(`/session/${enc(sessionID)}`),
      );
    } catch (error) {
      // A 404 means the throwaway session is already gone.
      if (error instanceof OpenCodeHttpError && error.status === 404) return;
      throw error;
    }
  }

  /**
   * Delete a session the user asked for. Unlike {@link deleteSession}, failures
   * surface so the caller can offer a retry, and a 404 means it is already gone.
   */
  async purgeSession(sessionID: string): Promise<void> {
    try {
      await this.request<unknown>(
        "DELETE",
        this.path(`/session/${enc(sessionID)}`),
      );
    } catch (error) {
      if (error instanceof OpenCodeHttpError && error.status === 404) return;
      throw error;
    }
  }

  async revertSession(sessionID: string, messageID: string): Promise<void> {
    await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(sessionID)}/revert/stage`),
      { body: { messageID } },
    );
    await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(sessionID)}/revert/commit`),
    );
  }

  /**
   * Only admits the compaction and resolves to its inbox id; completion
   * arrives on the event stream.
   */
  async summarizeSession(
    sessionID: string,
    model: { providerID: string; modelID: string },
  ): Promise<string | undefined> {
    await this.setModel(sessionID, model);
    const admitted = await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(sessionID)}/compact`),
      { body: { delivery: "queue" } },
    );
    return stringField(asRecord(admitted), "id");
  }

  /** Resolves to the v2 inbox id of the admitted prompt, when reported. */
  async promptAsync(
    input: PromptAdmissionInput & {
      delivery?: "queue" | "steer";
      /** The prompt was never sent: a v2 model or agent update failed first. */
      onPreSubmissionFailure?: () => void;
    },
  ): Promise<string | undefined> {
    try {
      await this.configureTurn(input);
    } catch (error) {
      input.onPreSubmissionFailure?.();
      throw error;
    }
    const admitted = await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(input.sessionID)}/prompt`),
      {
        body: v2PromptBody(
          input.parts,
          input.delivery ?? "queue",
          input.skills,
        ),
      },
    );
    return stringField(asRecord(admitted), "id");
  }

  /**
   * Execute a native slash command. The command owns its arguments and runs
   * inside the session; completion arrives on the event stream like a turn.
   */
  async runCommand(input: {
    sessionID: string;
    name: string;
    text?: string;
    model: { providerID: string; modelID: string };
    agent?: string;
    variant?: string;
    onPreSubmissionFailure?: () => void;
  }): Promise<void> {
    try {
      await this.configureTurn(input);
    } catch (error) {
      input.onPreSubmissionFailure?.();
      throw error;
    }
    await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(input.sessionID)}/command`),
      {
        body: {
          name: input.name,
          text: input.text ?? "",
        },
      },
    );
  }

  /**
   * One-shot generation through the stateless route. Unlike `prompt`, this
   * creates no provider session and leaves no SSE stream to clean up.
   */
  async generateText(input: {
    prompt: string;
    model?: { providerID: string; modelID: string; variant?: string };
    timeoutMs?: number;
  }): Promise<string> {
    const body: Record<string, unknown> = { prompt: input.prompt };
    if (input.model) {
      body.model = {
        providerID: input.model.providerID,
        id: input.model.modelID,
        ...(input.model.variant ? { variant: input.model.variant } : {}),
      };
    }
    const result = await this.request<{ text?: string }>(
      "POST",
      this.path("/experimental/generate/text"),
      { body, timeoutMs: input.timeoutMs },
    );
    return typeof result?.text === "string" ? result.text.trim() : "";
  }

  async prompt(
    input: PromptAdmissionInput & {
      timeoutMs?: number;
    },
  ): Promise<{ info?: Record<string, unknown>; parts?: unknown[] }> {
    await this.configureTurn(input);
    const result = await this.request<{ text?: string } | undefined>(
      "POST",
      this.path(`/session/${enc(input.sessionID)}/generate`),
      {
        body: { prompt: promptText(input.parts) },
        timeoutMs: input.timeoutMs,
      },
    );
    return {
      info: {},
      parts: result?.text ? [{ type: "text", text: result.text }] : [],
    };
  }

  async replyPermission(
    requestID: string,
    reply: "once" | "always" | "reject",
  ): Promise<void> {
    const sessionID = this.permissionSessions.get(requestID);
    // Another client may have answered between the UI click and this POST.
    // The server already settled the request, so replaying it would only
    // surface a spurious error and end the running turn. An id this client
    // never tracked is still a caller error.
    if (!sessionID) {
      if (this.settledPermissions.has(requestID)) return;
      throw new Error(`OpenCode permission ${requestID} has no owning session`);
    }
    await this.request<unknown>(
      "POST",
      this.path(
        `/session/${enc(sessionID)}/permission/${enc(requestID)}/reply`,
      ),
      { body: { decision: reply } },
    );
    this.permissionSessions.delete(requestID);
  }

  async replyQuestion(requestID: string, answers: string[][]): Promise<void> {
    const form = this.forms.get(requestID);
    // Settled by another client: treat the answer as a no-op, not a failure.
    if (!form) {
      if (this.settledForms.has(requestID)) return;
      throw new Error(`OpenCode form ${requestID} is not pending`);
    }
    const answer: Record<string, unknown> = {};
    form.fields.forEach((field, index) => {
      const values = answers[index] ?? [];
      const mapped = values.map(
        (value) => field.optionValues.get(value) ?? value,
      );
      if (field.type === "number" || field.type === "integer") {
        const text = (mapped[0] ?? "").trim();
        // Blank stays unanswered so the server enforces `required`; text
        // that is not a number goes through for the server to reject.
        if (!text) return;
        const number = Number(text);
        answer[field.key] = Number.isFinite(number) ? number : text;
        return;
      }
      answer[field.key] =
        field.type === "multiselect"
          ? mapped
          : field.type === "boolean"
            ? /^(yes|true)$/i.test((mapped[0] ?? "").trim())
            : mapped.length <= 1
              ? (mapped[0] ?? "")
              : mapped;
    });
    await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(form.sessionID)}/form/${enc(requestID)}/reply`),
      { body: { answer } },
    );
    this.forms.delete(requestID);
  }

  async rejectQuestion(requestID: string): Promise<void> {
    const form = this.forms.get(requestID);
    if (!form) {
      if (this.settledForms.has(requestID)) return;
      throw new Error(`OpenCode form ${requestID} is not pending`);
    }
    await this.request<unknown>(
      "DELETE",
      this.path(`/session/${enc(form.sessionID)}/form/${enc(requestID)}`),
    );
    this.forms.delete(requestID);
  }

  async subscribeEvents(
    sessionId: string,
    onEvent: (event: Record<string, unknown>) => void,
    onEnd?: (context?: SseEndContext) => void,
    resync?: OpenCodeResyncOptions,
  ): Promise<void> {
    const url = this.eventStreamUrl();
    const supervisor: SseSupervisor = {
      attempts: 0,
      timer: undefined,
      stopped: false,
    };
    const emitWire = (event: Record<string, unknown>) => {
      const frame = parseOpenCodeV2Frame(event);
      if (!frame) return;
      if (IGNORED_EVENT_TYPES.has(frame.type)) return;
      const mapped = this.mapV2InteractiveEvent({
        type: frame.type,
        properties: frame.properties,
      });
      if (mapped) onEvent(mapped);
    };
    const deliver = (data: string) => {
      const parsed = parseJson(data);
      const rec = asRecord(parsed);
      if (!rec) return;
      // A stream that delivers again has recovered: a later drop starts the
      // backoff from zero instead of inheriting an old run of failures.
      supervisor.attempts = 0;
      emitWire(rec);
    };
    sseSupervisors.set(sessionId, supervisor);
    if (resync) {
      const options = resync;
      this.resyncers.set(sessionId, () =>
        this.resyncAfterReconnect(options, emitWire, onEvent),
      );
    }
    const open = async (reopened: boolean) => {
      watchSse(sessionId, deliver, (context) =>
        this.handleSseEnd(
          sessionId,
          context,
          () => open(true),
          onEnd,
          supervisor,
        ),
      );
      await openHarnessSse(sessionId, url, this.headers(), true);
      if (reopened && resync) {
        // The stream is already open; a failed read must not close it.
        await this.resyncAfterReconnect(resync, emitWire, onEvent).catch(
          (error: unknown) =>
            logDebug("opencode resync", error),
        );
      }
    };
    await open(false);
  }

  /**
   * The event stream URL. When the user asked to cut noise, the server only
   * sends the types the app handles; unknown event types stay invisible
   * in that mode.
   */
  private eventStreamUrl(): string {
    const base = this.url(this.path("/event"));
    if (!loadOpenCodeSseFilter()) return base;
    return `${base}${base.includes("?") ? "&" : "?"}${SSE_FILTER_QUERY}`;
  }

  /** Rebuild the missed state of a live stream without reopening it. */
  async resyncEvents(sessionId: string): Promise<void> {
    await this.resyncers.get(sessionId)?.();
  }

  /**
   * A stream that ended without an error is a dropped connection: reopen it
   * with a backoff so the active turn survives. An error means the connect
   * failed, so the service is gone and the caller must end the turn.
   */
  private handleSseEnd(
    sessionId: string,
    context: SseEndContext | undefined,
    reopen: () => Promise<void>,
    terminal: ((context?: SseEndContext) => void) | undefined,
    supervisor: SseSupervisor,
  ): void {
    if (supervisor.stopped) return;
    const stopSupervisor = () => {
      supervisor.stopped = true;
      if (supervisor.timer !== undefined) {
        clearTimeout(supervisor.timer);
        supervisor.timer = undefined;
      }
      // A newer stream may already own this session id; never stop its
      // supervisor from a stale end callback.
      if (sseSupervisors.get(sessionId) === supervisor) {
        sseSupervisors.delete(sessionId);
      }
    };
    if (context?.error) {
      stopSupervisor();
      terminal?.(context);
      return;
    }
    if (supervisor.attempts >= SSE_RECONNECT_DELAYS_MS.length) {
      stopSupervisor();
      terminal?.({ error: "OpenCode event stream ended unexpectedly." });
      return;
    }
    const delay = SSE_RECONNECT_DELAYS_MS[supervisor.attempts] ?? 0;
    supervisor.attempts += 1;
    if (supervisor.timer !== undefined) {
      clearTimeout(supervisor.timer);
      supervisor.timer = undefined;
    }
    supervisor.timer = setTimeout(() => {
      supervisor.timer = undefined;
      if (supervisor.stopped) return;
      void reopen().catch((error: unknown) => {
        if (supervisor.stopped) return;
        stopSupervisor();
        terminal?.({
          error: `OpenCode event stream could not be reopened: ${
            error instanceof Error ? error.message : String(error)
          }`,
        });
      });
    }, delay);
  }

  /**
   * Rebuild what the dropped stream may have missed: pending forms and
   * permissions, the transcript of the current turn, and a terminal event the
   * server emitted while no stream was attached.
   */
  private async resyncAfterReconnect(
    options: OpenCodeResyncOptions,
    emitWire: (event: Record<string, unknown>) => void,
    emitLocal: (event: Record<string, unknown>) => void,
  ): Promise<void> {
    const owns = (sessionID: string) =>
      options.ownsSession(sessionID).catch(() => false);
    const pending = await this.listPendingInteractions(options.sessionID, owns);

    // A prompt missing from a list that answered was settled by another
    // client while the stream was down; close the local copy so the turn can
    // continue instead of waiting on an answer that no longer exists.
    const formIDs = new Set(
      pending.forms
        .map((form) => stringField(form, "id"))
        .filter((id): id is string => Boolean(id)),
    );
    for (const [id, known] of [...this.forms]) {
      if (formIDs.has(id) || !(await owns(known.sessionID))) continue;
      const covered =
        known.sessionID === options.sessionID
          ? pending.scopedFormsLoaded || pending.globalFormsLoaded
          : pending.globalFormsLoaded;
      if (!covered) continue;
      emitWire({
        type: "form.replied",
        properties: { id, sessionID: known.sessionID },
      });
    }

    const permissionIDs = new Set(
      pending.permissions
        .map((request) => stringField(request, "id"))
        .filter((id): id is string => Boolean(id)),
    );
    for (const [id, owner] of [...this.permissionSessions]) {
      if (permissionIDs.has(id) || !(await owns(owner))) continue;
      const covered =
        owner === options.sessionID
          ? pending.scopedPermissionsLoaded || pending.globalPermissionsLoaded
          : pending.globalPermissionsLoaded;
      if (!covered) continue;
      emitWire({
        type: "permission.replied",
        properties: { requestID: id, sessionID: owner },
      });
    }

    // Re-emitting a pending prompt is safe: the provider deduplicates by id.
    for (const form of pending.forms) {
      emitWire({ type: "form.created", properties: { form } });
    }
    for (const request of pending.permissions) {
      emitWire({ type: "permission.asked", properties: { request } });
    }

    const currentTurn = await this.currentTurnMessages(options.sessionID);
    if (currentTurn.length > 0) {
      emitLocal({
        type: "session.snapshot",
        properties: { sessionID: options.sessionID, messages: currentTurn },
      });
    }

    // A pending interaction means the execution is not over, even if the
    // server reports it idle; closing the turn would orphan the prompt.
    if (pending.forms.length > 0 || pending.permissions.length > 0) return;
    if (!options.turnPending()) return;
    if (
      !currentTurn.some(
        (message) => stringField(asRecord(message.info), "role") === "assistant",
      )
    ) {
      // A prompt admitted but not started also looks idle. Closing it here
      // would drop the rest of that turn, so wait for the stream instead.
      return;
    }
    const active = await this.listActiveSessions().catch(() => undefined);
    if (!active || active.includes(options.sessionID)) return;
    // A resynced terminal needs the matching delivery frame to settle the
    // awaited inbox; the reconnect can drop the one the server sent earlier.
    const awaitedID = options.awaitedInboxID?.();
    const emitTerminal = (event: Record<string, unknown>) => {
      if (awaitedID) {
        emitWire({
          type: "session.inbox.delivered",
          properties: { inboxID: awaitedID, sessionID: options.sessionID },
        });
      }
      emitWire(event);
    };
    const outcome = stringField(
      asRecord(await this.getSession(options.sessionID).catch(() => undefined)),
      "outcome",
    );
    if (outcome === "interrupted") {
      emitTerminal({
        type: "session.execution.interrupted",
        properties: { sessionID: options.sessionID },
      });
      return;
    }
    if (outcome === "failed") {
      emitTerminal({
        type: "session.execution.failed",
        properties: {
          sessionID: options.sessionID,
          error: {
            type: "provider.internal",
            message: harnessMessage("harness.opencode.stream_gap_failed"),
          },
        },
      });
      return;
    }
    emitTerminal({
      type: "session.execution.succeeded",
      properties: { sessionID: options.sessionID },
    });
  }

  /**
   * Pending interactions for the bound session and its descendants. The
   * session-scoped lists are the primary source; the global lists are the
   * fallback and also cover children. A failed read returns `undefined`
   * instead of an empty list, so absence never settles a live prompt.
   */
  private async listPendingInteractions(
    sessionID: string,
    ownsSession: (sessionID: string) => Promise<boolean>,
  ): Promise<{
    forms: Record<string, unknown>[];
    permissions: Record<string, unknown>[];
    scopedFormsLoaded: boolean;
    globalFormsLoaded: boolean;
    scopedPermissionsLoaded: boolean;
    globalPermissionsLoaded: boolean;
  }> {
    const [scopedForms, globalForms, scopedPermissions, globalPermissions] =
      await Promise.all([
        this.tryList(`/session/${enc(sessionID)}/form`),
        this.tryList("/form"),
        this.tryList(`/session/${enc(sessionID)}/permission`),
        this.tryList("/permission/request"),
      ]);
    const forms = await this.ownedUnique(
      [
        ...(scopedForms ?? []).map((item) =>
          withSession(asRecord(item.form) ?? item, sessionID),
        ),
        ...(globalForms ?? []).map((item) => asRecord(item.form) ?? item),
      ].filter((form) => {
        const status = stringField(asRecord(form.state), "status");
        return !status || status === "pending";
      }),
      ownsSession,
    );
    const permissions = await this.ownedUnique(
      [
        ...(scopedPermissions ?? []).map((item) =>
          withSession(asRecord(item.request) ?? item, sessionID),
        ),
        ...(globalPermissions ?? []).map(
          (item) => asRecord(item.request) ?? item,
        ),
      ],
      ownsSession,
    );
    return {
      forms,
      permissions,
      scopedFormsLoaded: scopedForms !== undefined,
      globalFormsLoaded: globalForms !== undefined,
      scopedPermissionsLoaded: scopedPermissions !== undefined,
      globalPermissionsLoaded: globalPermissions !== undefined,
    };
  }

  private async ownedUnique(
    items: Record<string, unknown>[],
    ownsSession: (sessionID: string) => Promise<boolean>,
  ): Promise<Record<string, unknown>[]> {
    const seen = new Set<string>();
    const owned: Record<string, unknown>[] = [];
    for (const item of items) {
      const id = stringField(item, "id");
      if (!id || seen.has(id)) continue;
      const owner = stringField(item, "sessionID");
      if (!owner || !(await ownsSession(owner))) continue;
      seen.add(id);
      owned.push(item);
    }
    return owned;
  }

  /** A list route, or `undefined` when the server does not answer it. */
  private async tryList(
    path: string,
  ): Promise<Record<string, unknown>[] | undefined> {
    try {
      const response = await this.request<unknown>("GET", this.path(path));
      return listFromResponse(response)
        .map((item) => asRecord(item))
        .filter((item): item is Record<string, unknown> => item !== null);
    } catch {
      return undefined;
    }
  }

  /**
   * Messages after the last user message, normalized to the part ids the live
   * translator uses so replaying a text or reasoning part emits only the
   * suffix the stream missed.
   */
  private async currentTurnMessages(
    sessionID: string,
  ): Promise<OpenCodeMessage[]> {
    // The current turn is at the tail. Fetch one newest-first page instead of
    // walking the whole session on every reconnect; a turn longer than a page
    // still falls back to the full history below.
    const recent = (
      await this.getMessages(sessionID, {
        order: "desc",
        maxMessages: MESSAGE_PAGE_SIZE,
      }).catch(() => [])
    ).reverse();
    let messages = recent;
    const lastUser = (list: OpenCodeMessage[]) => {
      for (let index = list.length - 1; index >= 0; index -= 1) {
        if (stringField(asRecord(list[index]?.info), "role") === "user") {
          return index;
        }
      }
      return -1;
    };
    let boundary = lastUser(messages);
    if (boundary < 0 && messages.length >= MESSAGE_PAGE_SIZE) {
      messages = await this.getMessages(sessionID).catch(() => []);
      boundary = lastUser(messages);
    }
    if (boundary < 0) return [];
    return messages.slice(boundary + 1).map((message) => {
      const messageID = stringField(asRecord(message.info), "id");
      if (!messageID) return message;
      const ordinals = new Map<string, number>();
      const parts = (message.parts ?? []).map((part) => {
        const record = asRecord(part);
        const type = stringField(record, "type");
        if (!record || (type !== "text" && type !== "reasoning")) return part;
        const ordinal = ordinals.get(type) ?? 0;
        ordinals.set(type, ordinal + 1);
        return { ...record, id: `${messageID}:${type}:${ordinal}`, messageID };
      });
      return { ...message, parts };
    });
  }

  async closeEvents(sessionId: string): Promise<void> {
    // Real session shutdown only. A dropped stream reopens through the
    // supervisor and keeps these maps, or a question answered after the
    // reconnect would be posted at a form the client no longer knows.
    stopOpenCodeSseSupervisor(sessionId);
    this.resyncers.delete(sessionId);
    await closeHarnessSse(sessionId).catch(() => undefined);
    this.permissionSessions.clear();
    this.settledPermissions.clear();
    this.forms.clear();
    this.settledForms.clear();
  }

  /**
   * The permission rules the server stores for "allow always" answers.
   */
  async listSavedPermissions(): Promise<SavedPermission[]> {
    const response = await this.request<unknown>(
      "GET",
      this.path("/permission/saved"),
    );
    const list = listFromResponse(response);
    return list
      .map((entry) => {
        const record = asRecord(entry) ?? {};
        const time = asRecord(record.time) ?? {};
        return {
          id: stringField(record, "id")?.trim() ?? "",
          projectID: stringField(record, "projectID") ?? undefined,
          action: stringField(record, "action")?.trim() ?? "",
          resource: stringField(record, "resource")?.trim() ?? "",
          created: typeof time.created === "number" ? time.created : undefined,
          updated: typeof time.updated === "number" ? time.updated : undefined,
        };
      })
      .filter((rule) => rule.id && rule.action && rule.resource);
  }

  /** Drop a stored permission rule. */
  async deleteSavedPermission(id: string): Promise<void> {
    await this.request<unknown>(
      "DELETE",
      this.path(`/permission/saved/${enc(id)}`),
    );
  }

  /**
   * The config the server reads for a directory, in precedence order: the
   * config directories first, then the documents that override them.
   */
  async getConfig(): Promise<OpenCodeConfigEntry[]> {
    const response = await this.request<unknown>("GET", this.path("/config"));
    const list = listFromResponse(response);
    return list.map((entry) => {
      const record = asRecord(entry) ?? {};
      const type = stringField(record, "type");
      const path = stringField(record, "path") ?? "";
      if (type === "document") {
        return {
          type: "document" as const,
          path,
          info: asRecord(record.info) ?? {},
        };
      }
      return { type: "directory" as const, path };
    });
  }

  /** The plugins the server loaded for this directory. */
  async listPlugins(): Promise<OpenCodePlugin[]> {
    const response = await this.request<unknown>("GET", this.path("/plugin"));
    return parsePlugins(response);
  }

  /** Ask the server whether a plugin has a newer version. */
  async checkPluginUpdates(target?: string): Promise<OpenCodePlugin[]> {
    const response = await this.request<unknown>(
      "POST",
      this.path("/plugin/check"),
      { body: target ? { target } : {} },
    );
    return parsePlugins(response);
  }

  /** Update the named plugins. The server answers 204 when it is done. */
  async updatePlugins(targets: string[]): Promise<void> {
    if (targets.length === 0) return;
    await this.request<unknown>("POST", this.path("/plugin/update"), {
      body: { targets },
    });
  }

  async listModels(): Promise<unknown[]> {
    return this.request<unknown[]>("GET", this.path("/model"));
  }

  async listProviders(): Promise<unknown[]> {
    return this.request<unknown[]>("GET", this.path("/provider"));
  }

  async listAgents(): Promise<unknown[]> {
    return this.request<unknown[]>("GET", this.path("/agent"));
  }

  /** The shell commands still running for this directory. */
  async listShells(): Promise<OpenCodeShell[]> {
    const response = await this.request<unknown>("GET", this.path("/shell"));
    return parseShellList(response);
  }

  /** One shell command, including its exit status once it finished. */
  async getShell(id: string): Promise<OpenCodeShell> {
    const response = await this.request<unknown>(
      "GET",
      this.path(`/shell/${encodeURIComponent(id)}`),
    );
    return parseShell(unwrapData(response));
  }

  /** Stops a running shell command. */
  async deleteShell(id: string): Promise<void> {
    await this.request<unknown>(
      "DELETE",
      this.path(`/shell/${encodeURIComponent(id)}`),
    );
  }

  /** Combined output captured so far, from an absolute cursor. */
  async shellOutput(
    id: string,
    options?: { cursor?: number; limit?: number },
  ): Promise<{ output: string; cursor: number; truncated: boolean }> {
    const query: Record<string, string> = {};
    if (options?.cursor !== undefined) query.cursor = String(options.cursor);
    if (options?.limit !== undefined) query.limit = String(options.limit);
    const response = await this.request<unknown>(
      "GET",
      this.path(`/shell/${encodeURIComponent(id)}/output`),
      { query },
    );
    const data = asRecord(unwrapData(response)) ?? {};
    return {
      output: stringField(data, "output") ?? "",
      cursor: typeof data.cursor === "number" ? data.cursor : 0,
      truncated: data.truncated === true,
    };
  }

  /** The skills the server registered for this directory. */
  async listSkills(): Promise<OpenCodeSkill[]> {
    const response = await this.request<unknown>("GET", this.path("/skill"));
    return parseSkills(response);
  }

  /** The MCP servers the server knows for this directory and their state. */
  async listMcp(): Promise<OpenCodeMcpServer[]> {
    const response = await this.request<unknown>("GET", this.path("/mcp"));
    return parseMcpServers(response);
  }

  /**
   * The slash commands the server resolves for this directory: its built-ins
   * plus whatever its config declares. The server only publishes a name and
   * a description; subcommands live in the description text.
   */
  async listCommands(): Promise<OpenCodeCommand[]> {
    const response = await this.request<unknown>("GET", this.path("/command"));
    return parseCommands(response);
  }

  /**
   * Health handshake with the running server. Returns undefined when the
   * service predates `GET /api/info` or answers without the expected shape;
   * the caller keeps the CLI version check in that case.
   */
  async getInfo(): Promise<{ version: string; pid: number } | undefined> {
    let raw: unknown;
    try {
      raw = await this.request<unknown>("GET", this.path("/info"));
    } catch (error) {
      if (error instanceof OpenCodeHttpError && error.status === 404) {
        return undefined;
      }
      throw error;
    }
    const info = asRecord(raw);
    const version = stringField(info, "version");
    const pid = info?.pid;
    if (!version || typeof pid !== "number") return undefined;
    return { version, pid };
  }

  /**
   * Server default model (`GET /api/model/default`). The shape is the same
   * `Model.Info` the catalog parser consumes: `id` is the selectable name and
   * `modelID` the upstream one.
   */
  async getDefaultModel(): Promise<
    { providerID: string; modelID: string; alias?: string } | undefined
  > {
    const raw = await this.request<unknown>("GET", this.path("/model/default"));
    const info = asRecord(raw);
    const providerID = stringField(info, "providerID");
    const modelID = stringField(info, "modelID");
    const alias = stringField(info, "id");
    const resolved = modelID ?? alias;
    if (!providerID || !resolved) return undefined;
    return {
      providerID,
      modelID: resolved,
      ...(alias ? { alias } : {}),
    };
  }

  private async configureTurn(input: {
    sessionID: string;
    model: { providerID: string; modelID: string };
    agent?: string;
    variant?: string;
  }): Promise<void> {
    const updates: Promise<void>[] = [
      this.setModel(input.sessionID, input.model, input.variant),
    ];
    if (input.agent) updates.push(this.setAgent(input.sessionID, input.agent));
    await Promise.all(updates);
  }

  private async setModel(
    sessionID: string,
    model: { providerID: string; modelID: string },
    variant?: string,
  ): Promise<void> {
    // Re-assert on every turn instead of trusting a local cache: another
    // OpenCode client may have changed the session's model, and the server's
    // selection events are filtered out of this stream.
    await this.assertKnownVariant(model, variant);
    await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(sessionID)}/model`),
      {
        body: {
          model: {
            providerID: model.providerID,
            id: model.modelID,
            ...(variant ? { variant } : {}),
          },
        },
      },
    );
  }

  /**
   * Refuses a variant the server does not list before creating a turn. The
   * server rejects it too, but only after the session and prompt exist. A
   * failed probe leaves the map empty, so an older server keeps working and
   * the server-side error remains the fallback.
   */
  private async assertKnownVariant(
    model: { providerID: string; modelID: string },
    variant?: string,
  ): Promise<void> {
    if (!variant) return;
    this.modelVariants ??= await this.loadModelVariants();
    const known = this.modelVariants.get(
      `${model.providerID}/${model.modelID}`,
    );
    if (known && !known.has(variant)) {
      throw new Error(
        harnessMessage("harness.opencode.unknown_variant", {
          model: `${model.providerID}/${model.modelID}`,
          variant,
        }),
      );
    }
  }

  private async loadModelVariants(): Promise<Map<string, Set<string>>> {
    const variantsByModel = new Map<string, Set<string>>();
    let raw: unknown[];
    try {
      raw = await this.listModels();
    } catch {
      return variantsByModel;
    }
    for (const value of Array.isArray(raw) ? raw : []) {
      const record = asRecord(value);
      const providerID = stringField(record, "providerID");
      if (!record || !providerID) continue;
      const id = stringField(record, "id");
      const modelID = stringField(record, "modelID");
      // `id` is the selectable name and may carry the provider prefix; the
      // catalog stores the stripped form in `nativeId`.
      const selectable = id?.startsWith(`${providerID}/`)
        ? id.slice(providerID.length + 1)
        : (id ?? modelID);
      if (!selectable) continue;
      const variants = new Set<string>();
      if (Array.isArray(record.variants)) {
        for (const variant of record.variants) {
          const variantID =
            typeof variant === "string"
              ? variant
              : stringField(asRecord(variant), "id");
          if (variantID) variants.add(variantID);
        }
      } else {
        for (const variantID of Object.keys(
          asRecord(record.variants) ?? {},
        )) {
          variants.add(variantID);
        }
      }
      variantsByModel.set(`${providerID}/${selectable}`, variants);
      if (modelID && modelID !== selectable) {
        variantsByModel.set(`${providerID}/${modelID}`, variants);
      }
    }
    return variantsByModel;
  }

  private async setAgent(sessionID: string, agent: string): Promise<void> {
    // See setModel: the server is the source of truth for both selections.
    await this.request<unknown>(
      "POST",
      this.path(`/session/${enc(sessionID)}/agent`),
      { body: { agent } },
    );
  }

  private mapV2InteractiveEvent(
    event: Record<string, unknown>,
  ): Record<string, unknown> | null {
    const type = stringField(event, "type");
    const properties = asRecord(event.properties) ?? {};
    if (type === "permission.asked") {
      const request = asRecord(properties.request) ?? properties;
      const id = stringField(request, "id");
      const sessionID = stringField(request, "sessionID");
      if (id && sessionID) {
        rememberPending(this.permissionSessions, id, sessionID);
      }
      const source = asRecord(request.source);
      const existingTool = asRecord(request.tool);
      return {
        ...event,
        properties: {
          ...request,
          permission:
            stringField(request, "permission") ??
            stringField(request, "action") ??
            "tool",
          patterns: Array.isArray(request.patterns)
            ? request.patterns
            : Array.isArray(request.resources)
              ? request.resources
              : [],
          tool:
            existingTool ??
            (source
              ? {
                  ...source,
                  callID: stringField(source, "id"),
                }
              : undefined),
        },
      };
    }
    if (type === "form.replied") {
      // Another client may answer the form first. Drop the local copy so a
      // stale reply is never posted back at a settled form.
      const id =
        stringField(properties, "id") ?? stringField(properties, "formID");
      if (id) {
        this.forms.delete(id);
        rememberSettled(this.settledForms, id);
      }
      return event;
    }
    if (type === "permission.replied") {
      const id =
        stringField(properties, "requestID") ?? stringField(properties, "id");
      if (id) {
        this.permissionSessions.delete(id);
        rememberSettled(this.settledPermissions, id);
      }
      return event;
    }
    if (type !== "form.created") return event;
    const form = asRecord(properties.form) ?? properties;
    const id = stringField(form, "id");
    const sessionID = stringField(form, "sessionID");
    // 2.1.4 labels a user question `metadata.kind: "question"`. Any other kind
    // is a form this app has no UI for, so it must not become a question. A
    // missing kind keeps the older behaviour and is treated as a question.
    const kind = stringField(asRecord(form.metadata), "kind");
    if (kind && kind !== "question") return null;
    const fields = Array.isArray(form.fields)
      ? form.fields.map(asRecord).filter((field) => field !== null)
      : [];
    if (!id || !sessionID) return null;
    const formFields = fields.map((field, index) => {
      const key = stringField(field, "key") ?? `field_${index}`;
      const optionValues = new Map<string, string>();
      for (const option of Array.isArray(field.options) ? field.options : []) {
        const rec = asRecord(option);
        const label = stringField(rec, "label");
        const value = stringField(rec, "value");
        if (label && value) optionValues.set(label, value);
      }
      return { key, type: stringField(field, "type"), optionValues };
    });
    rememberPending(this.forms, id, { sessionID, fields: formFields });
    return {
      ...event,
      type: "question.asked",
      properties: {
        id,
        sessionID,
        questions: fields.map((field, index) => {
          const fieldType = stringField(field, "type");
          const options = Array.isArray(field.options)
            ? field.options
                .map((option) => {
                  const rec = asRecord(option);
                  const label =
                    stringField(rec, "label") ??
                    stringField(rec, "value") ??
                    (typeof option === "string" ? option : undefined);
                  if (!label) return null;
                  const description = stringField(rec, "description");
                  return description ? { label, description } : { label };
                })
                .filter((option) => option !== null)
            : fieldType === "boolean"
              ? [{ label: "Yes" }, { label: "No" }]
              : [];
          return {
            id: formFields[index].key,
            header: stringField(field, "title"),
            question:
              stringField(field, "description") ??
              stringField(field, "prompt") ??
              stringField(field, "title") ??
              formFields[index].key,
            multiple: fieldType === "multiselect",
            custom:
              typeof field.custom === "boolean"
                ? field.custom
                : options.length === 0,
            options,
          };
        }),
      },
    };
  }

  private async request<T>(
    method: string,
    path: string,
    opts?: OpenCodeRequestOptions,
  ): Promise<T> {
    return unwrapData<T>(await this.requestJson(method, path, opts));
  }

  /** A request that keeps the top-level `data` envelope and its cursor. */
  private async requestJson(
    method: string,
    path: string,
    opts?: OpenCodeRequestOptions,
  ): Promise<unknown> {
    const url = this.url(path, opts?.query);
    const hasBody = opts?.body !== undefined;
    const response = await harnessHttp({
      url,
      method,
      headers: this.headers(hasBody),
      body: hasBody ? JSON.stringify(opts?.body ?? {}) : undefined,
      timeoutMs: opts?.timeoutMs,
      opencodeAuth: true,
    });
    if (response.status === 204 || response.body.trim() === "") {
      if (response.status >= 400) {
        throw new OpenCodeHttpError(
          response.status,
          response.body,
          httpErrorMessage(response.status, response.body),
        );
      }
      return undefined;
    }
    const parsed = parseJson(response.body);
    if (response.status >= 400) {
      throw new OpenCodeHttpError(
        response.status,
        parsed,
        httpErrorMessage(response.status, response.body, parsed),
      );
    }
    return parsed;
  }

  private url(path: string, query?: Record<string, string>): string {
    const url = new URL(path, `${this.baseUrl.replace(/\/$/, "")}/`);
    if (this.directory) {
      url.searchParams.set("directory", this.directory);
      // The v2 routes scope by `location[directory]`; plain `directory` is
      // only read by `/api/session` and is ignored everywhere else.
      url.searchParams.set("location[directory]", this.directory);
    }
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, value);
      }
    }
    return url.toString();
  }

  private headers(json = false): Record<string, string> {
    return {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(this.directory
        ? { "x-opencode-directory": encodeURIComponent(this.directory) }
        : {}),
    };
  }

  private path(path: string): string {
    return `/api${path}`;
  }
}

function enc(value: string): string {
  return encodeURIComponent(value);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

function unwrapData<T>(value: unknown): T {
  const rec = asRecord(value);
  if (rec && "data" in rec && rec.data !== undefined) return rec.data as T;
  return value as T;
}

/** Session-scoped lists may omit the owner; the route already proves it. */
function withSession(
  item: Record<string, unknown>,
  sessionID: string,
): Record<string, unknown> {
  return stringField(item, "sessionID") ? item : { ...item, sessionID };
}

function promptText(parts: OpenCodePromptPart[]): string {
  return parts
    .filter(
      (part): part is Extract<OpenCodePromptPart, { type: "text" }> =>
        part.type === "text",
    )
    .map((part) => part.text)
    .join("\n\n");
}

function v2PromptBody(
  parts: OpenCodePromptPart[],
  delivery: "queue" | "steer",
  skills?: OpenCodeSkillAttachment[],
): Record<string, unknown> {
  return {
    text: promptText(parts),
    files: parts
      .filter(
        (part): part is Extract<OpenCodePromptPart, { type: "file" }> =>
          part.type === "file",
      )
      .map((part) => ({ uri: part.url, name: part.filename })),
    // v2 loads skill bodies server-side from the attached ids.
    ...(skills && skills.length > 0 ? { skills } : {}),
    delivery,
  };
}

/** v2 reports a session's folder as `location.directory`. */
function normalizeSession(session: OpenCodeSession): OpenCodeSession {
  const rec = asRecord(session);
  if (!rec) return session;
  const directory =
    stringField(rec, "directory") ??
    stringField(asRecord(rec.location), "directory");
  return directory ? { ...session, directory } : session;
}

function normalizeV2Message(value: unknown): OpenCodeMessage {
  const rec = asRecord(value);
  if (!rec) return {};
  const info = asRecord(rec.info);
  if (info) {
    // A typed v2 message already has the shape the provider consumes; copy
    // only the declared fields instead of trusting every server property.
    return { info, ...(Array.isArray(rec.parts) ? { parts: rec.parts } : {}) };
  }
  const type = stringField(rec, "type");
  const role =
    type === "user" ? "user" : type === "assistant" ? "assistant" : undefined;
  const files = Array.isArray(rec.files)
    ? rec.files.map((file) => {
        const item = asRecord(file);
        return {
          type: "file",
          mime: stringField(item, "mime"),
          filename: stringField(item, "name"),
          url: stringField(item, "uri"),
        };
      })
    : [];
  const content = Array.isArray(rec.content)
    ? rec.content.map((part, index) => {
        const item = asRecord(part) ?? {};
        const partType = stringField(item, "type");
        const id =
          stringField(item, "id") ?? `${stringField(rec, "id")}:${index}`;
        const state = asRecord(item.state);
        return {
          ...item,
          id,
          messageID: stringField(rec, "id"),
          ...(partType === "tool"
            ? {
                tool: stringField(item, "name"),
                callID: id,
                ...(state
                  ? {
                      state: {
                        ...state,
                        output:
                          state.output ?? openCodeV2ContentText(state.content),
                      },
                    }
                  : {}),
              }
            : {}),
        };
      })
    : [];
  return {
    info: { ...rec, ...(role ? { role } : {}) },
    parts: [
      ...(typeof rec.text === "string"
        ? [{ type: "text", text: rec.text }]
        : []),
      ...content,
      ...files,
    ],
  };
}

function rememberPending<K, V>(map: Map<K, V>, key: K, value: V): void {
  rememberBounded(map, key, value, 256);
}

function httpErrorMessage(
  status: number,
  raw: string,
  parsed: unknown = parseJson(raw),
): string {
  const rec = asRecord(parsed);
  const nested = asRecord(rec?.error) ?? asRecord(rec?.data);
  const message =
    (typeof rec?.message === "string" && rec.message.trim()) ||
    (typeof nested?.message === "string" && nested.message.trim()) ||
    raw.trim();
  return message || `OpenCode HTTP ${status}`;
}
