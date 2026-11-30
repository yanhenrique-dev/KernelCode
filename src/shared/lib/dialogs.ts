/**
 * The app's shared confirm/alert dialogs. Call sites keep the old shape —
 * `await confirmAction(text)` and `showError(error)` — but the dialog is now
 * the app's own Modal (rendered by `<DialogsHost />` at the app root) instead
 * of the OS sheet, so it wears the app's theme, language and buttons.
 *
 * One dialog at a time: later requests queue and appear in order. Escape and
 * the scrim both resolve as a cancel.
 *
 * `confirmActionOrCancel` is for quit/reload/close handlers: if no host is
 * mounted (React may already be unmounting), it settles as a cancel instead
 * of hanging the OS handshake forever.
 */

export type ConfirmOptions = {
  title?: string;
  /** `warning` (the default) marks a destructive action: OK renders red. */
  kind?: "info" | "warning" | "error";
  okLabel?: string;
  cancelLabel?: string;
};

export type DialogRequest = {
  id: number;
  /** `confirm` offers Cancel + OK; `alert` offers OK only. */
  mode: "confirm" | "alert";
  kind: "info" | "warning" | "error";
  text: string;
  title?: string;
  okLabel?: string;
  cancelLabel?: string;
};

let nextId = 0;
let current: DialogRequest | null = null;
let resolveOfCurrent: ((value: boolean) => void) | undefined;
type QueuedDialog = {
  request: DialogRequest;
  resolve: (value: boolean) => void;
};
const queued: QueuedDialog[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function openDialog(
  request: Omit<DialogRequest, "id">,
): { id: number; promise: Promise<boolean> } {
  let resolve!: (value: boolean) => void;
  const promise = new Promise<boolean>((done) => {
    resolve = done;
  });
  const item: QueuedDialog = {
    request: { ...request, id: (nextId += 1) },
    resolve,
  };
  if (current) {
    queued.push(item);
  } else {
    current = item.request;
    resolveOfCurrent = item.resolve;
    emit();
  }
  return { id: item.request.id, promise };
}

function settleCurrent(choice: boolean): void {
  if (!current) return;
  const resolve = resolveOfCurrent;
  current = null;
  resolveOfCurrent = undefined;
  emit();
  resolve?.(choice);
  const next = queued.shift();
  if (next) {
    current = next.request;
    resolveOfCurrent = next.resolve;
    emit();
  }
}

/** Resolve a pending request as a cancel; the fallback timer uses this. */
function cancelPending(id: number): void {
  if (current?.id === id) {
    settleCurrent(false);
    return;
  }
  const index = queued.findIndex((item) => item.request.id === id);
  if (index >= 0) {
    const [item] = queued.splice(index, 1);
    item?.resolve(false);
  }
}

/** The dialog the host should render, or null between dialogs. */
export function dialogsCurrent(): DialogRequest | null {
  return current;
}

export function dialogsSubscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The host calls this when the dialog leaves the screen. */
export function dialogsSettle(choice: boolean): void {
  settleCurrent(choice);
}

/** The shared confirm request shape, so both entry points render identically. */
function confirmRequest(
  text: string,
  options: ConfirmOptions,
): Omit<DialogRequest, "id"> {
  return {
    mode: "confirm",
    kind: options.kind ?? "warning",
    text,
    ...(options.title ? { title: options.title } : {}),
    ...(options.okLabel ? { okLabel: options.okLabel } : {}),
    ...(options.cancelLabel ? { cancelLabel: options.cancelLabel } : {}),
  };
}

/** Ask for confirmation in an app-styled modal. Resolves with the choice. */
export async function confirmAction(
  text: string,
  options: ConfirmOptions = {},
): Promise<boolean> {
  return openDialog(confirmRequest(text, options)).promise;
}

/**
 * `confirmAction` with a watchdog for lifecycle handlers. A quit, reload or
 * window close can run while React is tearing down, so no `<DialogsHost />`
 * may ever paint the request. Without a deadline the promise would stay queued
 * and freeze the handshake; this resolves as "no" instead, leaving files and
 * turns alone. A still-painted dialog keeps its watchdog cleared by the answer.
 */
export function confirmActionOrCancel(
  text: string,
  options: ConfirmOptions & { timeoutMs?: number } = {},
): Promise<boolean> {
  const { timeoutMs = 10_000, ...dialogOptions } = options;
  const { id, promise } = openDialog(confirmRequest(text, dialogOptions));
  let timedOut = false;
  const watchdog = setTimeout(() => {
    timedOut = true;
    cancelPending(id);
  }, timeoutMs);
  return promise.then(
    (value) => {
      if (!timedOut) clearTimeout(watchdog);
      return value;
    },
    () => {
      if (!timedOut) clearTimeout(watchdog);
      return false;
    },
  );
}

/**
 * Show an error in an app-styled modal: OK only, error detail in the standard
 * alert box.
 */
export async function showError(
  error: unknown,
  title?: string,
): Promise<void> {
  const text = error instanceof Error ? error.message : String(error);
  await openDialog({
    mode: "alert",
    kind: "error",
    text,
    ...(title ? { title } : {}),
  }).promise;
}

/** Clears the queue without resolving anyone: tests only. */
export function dialogsResetForTests(): void {
  current = null;
  resolveOfCurrent = undefined;
  queued.length = 0;
  emit();
}
