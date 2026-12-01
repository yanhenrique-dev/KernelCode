export type LinePayload = { sessionId: string; line: string };
// The desktop batches a frame's stdout lines and SSE events into one event;
// the remote host still sends them one at a time.
export type LinesPayload =
  | LinePayload
  | { sessionId: string; lines: string[] };
export type ExitPayload = {
  sessionId: string;
  code: number | null;
  pid?: number;
};
export type SsePayload =
  | { sessionId: string; data: string }
  | { sessionId: string; events: string[] };
export type SseEndPayload = {
  sessionId: string;
  error?: string | null;
  /** Frames the stream could not hand over; a nonzero count means data loss. */
  dropped?: number | null;
};

export type LineHandler = (line: string) => void;
export type ExitHandler = (code: number | null) => void;
export type SseHandler = (data: string) => void;
/** Why a stream ended: an error, dropped frames, or a clean close. */
export type SseEndContext = {
  error?: string;
  dropped?: number;
};
export type SseEndHandler = (context?: SseEndContext) => void;

export const lineHandlers = new Map<string, LineHandler>();
export const exitHandlers = new Map<string, ExitHandler>();
export const lineBuffer = new Map<string, string[]>();
export const stderrHandlers = new Map<string, LineHandler>();
export const sseHandlers = new Map<string, SseHandler>();
export const sseEndHandlers = new Map<string, SseEndHandler>();
export const sseBuffer = new Map<string, string[]>();
// Output is broadcast to every window. Only ids this window spawned or opened
// may buffer while unwatched; anything else would be held until the bridge
// is torn down, since nothing here ever watches or unwatches it.
export const ownedChildren = new Set<string>();
export const ownedSse = new Set<string>();
export const livePid = new Map<string, number>();
export const pendingExit = new Map<
  string,
  Array<{ code: number | null; pid: number }>
>();

export const MAX_BUFFERED = 1000;

/** True when this exit belongs to the child we currently have spawned. */
export function isCurrentChildExit(
  expectedPid: number | undefined,
  exitedPid: number | undefined,
): boolean {
  if (expectedPid == null || expectedPid <= 0) return false;
  if (exitedPid == null || exitedPid <= 0) return false;
  return exitedPid === expectedPid;
}

export function pushBounded(
  map: Map<string, string[]>,
  sessionId: string,
  item: string,
) {
  const queued = map.get(sessionId) ?? [];
  queued.push(item);
  if (queued.length > MAX_BUFFERED) {
    queued.splice(0, queued.length - MAX_BUFFERED);
  }
  map.set(sessionId, queued);
}

export function dispatchChildStdout(payload: LinesPayload): void {
  const { sessionId } = payload;
  const lines = "lines" in payload ? payload.lines : [payload.line];
  for (const line of lines) {
    // A handler may detach mid-batch; later lines follow the old path.
    const handler = lineHandlers.get(sessionId);
    if (handler) handler(line);
    else if (ownedChildren.has(sessionId)) {
      pushBounded(lineBuffer, sessionId, line);
    }
  }
}

export function dispatchChildStderr(payload: LinePayload): void {
  const { sessionId, line } = payload;
  stderrHandlers.get(sessionId)?.(line);
}

export function dispatchChildExit(payload: ExitPayload): void {
  const { sessionId, code, pid } = payload;
  const handler = exitHandlers.get(sessionId);
  if (!handler || pid == null || pid <= 0) return;
  const currentPid = livePid.get(sessionId);
  if (isCurrentChildExit(currentPid, pid)) {
    livePid.delete(sessionId);
    handler(code);
    return;
  }
  if (currentPid != null) return;
  const exits = pendingExit.get(sessionId) ?? [];
  exits.push({ code, pid });
  if (exits.length > 8) exits.splice(0, exits.length - 8);
  pendingExit.set(sessionId, exits);
}

export function dispatchChildSse(payload: SsePayload): void {
  const { sessionId } = payload;
  const events = "events" in payload ? payload.events : [payload.data];
  for (const data of events) {
    const handler = sseHandlers.get(sessionId);
    if (handler) handler(data);
    else if (ownedSse.has(sessionId)) {
      pushBounded(sseBuffer, sessionId, data);
    }
  }
}

export function dispatchChildSseEnd(payload: SseEndPayload): void {
  const { sessionId, error, dropped } = payload;
  sseEndHandlers.get(sessionId)?.({
    ...(error ? { error } : {}),
    ...(dropped ? { dropped } : {}),
  });
}

/** Drops every watcher and queue, leaving module state as it started. */
export function clearChildEventState(): void {
  lineHandlers.clear();
  exitHandlers.clear();
  lineBuffer.clear();
  stderrHandlers.clear();
  sseHandlers.clear();
  sseEndHandlers.clear();
  sseBuffer.clear();
  ownedChildren.clear();
  ownedSse.clear();
  livePid.clear();
  pendingExit.clear();
}

export function watchChild(
  sessionId: string,
  onLine: LineHandler,
  onExit: ExitHandler,
  onStderr?: LineHandler,
): void {
  const queued = lineBuffer.get(sessionId);
  lineBuffer.delete(sessionId);
  lineHandlers.set(sessionId, onLine);
  exitHandlers.set(sessionId, onExit);
  // Re-watching without a stderr handler must not keep the previous one alive.
  if (onStderr) stderrHandlers.set(sessionId, onStderr);
  else stderrHandlers.delete(sessionId);
  if (queued) queued.forEach(onLine);
}

export function unwatchChild(sessionId: string): void {
  lineHandlers.delete(sessionId);
  exitHandlers.delete(sessionId);
  lineBuffer.delete(sessionId);
  ownedChildren.delete(sessionId);
  stderrHandlers.delete(sessionId);
  pendingExit.delete(sessionId);
}

export function watchSse(
  sessionId: string,
  onData: SseHandler,
  onEnd?: SseEndHandler,
): void {
  const queued = sseBuffer.get(sessionId);
  sseBuffer.delete(sessionId);
  sseHandlers.set(sessionId, onData);
  // The end callback belongs to the watcher that supplied it.
  if (onEnd) sseEndHandlers.set(sessionId, onEnd);
  else sseEndHandlers.delete(sessionId);
  if (queued) queued.forEach(onData);
}

export function unwatchSse(sessionId: string): void {
  sseHandlers.delete(sessionId);
  sseEndHandlers.delete(sessionId);
  sseBuffer.delete(sessionId);
  ownedSse.delete(sessionId);
}
