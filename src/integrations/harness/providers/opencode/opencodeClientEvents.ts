/**
 * The OpenCode SSE subscription and its reconnect supervisor. A stream that
 * ends without an error is a dropped connection and is reopened with backoff;
 * an error means the service is gone and the caller must end the turn.
 */
import {
  closeHarnessSse,
  openHarnessSse,
  watchSse,
  type SseEndContext,
} from "../../core/child";
import { loadOpenCodeSseFilter } from "../../../../features/settings/model/prefs";
import { logDebug } from "../../../../shared/lib/log";
import { OpenCodeHttp, parseJson } from "./opencodeClientHttp";
import { asRecord } from "./opencodeProtocol";
import {
  IGNORED_EVENT_TYPES,
  parseOpenCodeV2Frame,
  SSE_FILTER_EVENT_TYPES,
} from "./opencodeV2Events";
import type { OpenCodeInteractive } from "./opencodeClientInteractive";
import type { OpenCodeResync } from "./opencodeClientResync";
import type { OpenCodeResyncOptions } from "./opencodeClientTypes";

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

/** Per-stream reconnect bookkeeping. */
type SseSupervisor = {
  attempts: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  stopped: boolean;
};

/** Reconnect supervisors of the open streams, keyed by KernelCode session. */
const sseSupervisors = new Map<string, SseSupervisor>();

/** Cancels a pending reconnect, so a stopped session opens no new stream. */
export function stopOpenCodeSseSupervisor(sessionId: string): void {
  const supervisor = sseSupervisors.get(sessionId);
  if (!supervisor) return;
  supervisor.stopped = true;
  if (supervisor.timer) clearTimeout(supervisor.timer);
  sseSupervisors.delete(sessionId);
}

export class OpenCodeEventStream {
  /** Per-stream resync used after resume; present while the stream lives. */
  private readonly resyncers = new Map<string, () => Promise<void>>();

  constructor(
    private readonly http: OpenCodeHttp,
    private readonly interactive: OpenCodeInteractive,
    private readonly resyncController: OpenCodeResync,
  ) {}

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
      const mapped = this.interactive.mapEvent({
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
        this.resyncController.afterReconnect(options, emitWire, onEvent),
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
      await openHarnessSse(sessionId, url, this.http.headers(), true);
      if (reopened && resync) {
        // The stream is already open; a failed read must not close it.
        await this.resyncController
          .afterReconnect(resync, emitWire, onEvent)
          .catch((error: unknown) => logDebug("opencode resync", error));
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
    const base = this.http.url(this.http.path("/event"));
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

  async closeEvents(sessionId: string): Promise<void> {
    // Real session shutdown only. A dropped stream reopens through the
    // supervisor and keeps these maps, or a question answered after the
    // reconnect would be posted at a form the client no longer knows.
    stopOpenCodeSseSupervisor(sessionId);
    this.resyncers.delete(sessionId);
    await closeHarnessSse(sessionId).catch(() => undefined);
    this.interactive.clear();
  }
}
