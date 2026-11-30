/**
 * What the busy-window dialog answered. `cancel` is an answer, not a timeout:
 * the caller must not fall back to the native dialog when the user said no.
 */
export type CloseConfirmChoice = "background" | "quit" | "cancel";

export type CloseConfirmRequest = {
  id: number;
  message: string;
  settle: (choice: CloseConfirmChoice | null) => void;
};

let current: CloseConfirmRequest | null = null;
let watchdog: ReturnType<typeof setTimeout> | undefined;
let counter = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeCloseConfirm(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function closeConfirmRequest(): CloseConfirmRequest | null {
  return current;
}

/**
 * Asks through the app's own dialog instead of a GTK window.
 *
 * Resolves the choice, or `null` when the user cancelled or no webview answered
 * in time: the caller then falls back to the native dialog, so a frozen render
 * can never leave the window stuck.
 *
 * The window is generous on purpose. A busy machine (two builds, the transcript
 * streaming) can keep the renderer from painting the dialog for seconds; the
 * old two-second deadline fired the GTK dialog before the app's own dialog had
 * a chance to be seen, and then both were on screen.
 */
export function requestCloseConfirm(
  message: string,
  fallbackMs = 10_000,
): Promise<CloseConfirmChoice | null> {
  return new Promise((resolve) => {
    const id = (counter += 1);
    let settled = false;
    const finish = (value: CloseConfirmChoice | null) => {
      if (settled) return;
      settled = true;
      if (watchdog !== undefined) clearTimeout(watchdog);
      watchdog = undefined;
      if (current?.id === id) {
        current = null;
        emit();
      }
      resolve(value);
    };
    current = { id, message, settle: (choice) => finish(choice) };
    watchdog = setTimeout(() => finish(null), fallbackMs);
    emit();
  });
}

/** The dialog painted: stop counting against the webview, not against the user. */
export function ackCloseConfirm(id: number) {
  if (current?.id !== id) return;
  if (watchdog === undefined) return;
  clearTimeout(watchdog);
  watchdog = undefined;
}
