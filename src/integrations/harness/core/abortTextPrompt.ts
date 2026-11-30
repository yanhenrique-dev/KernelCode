import { logDebug } from "../../../shared/lib/log";

export function btwTextCancelled(): Error {
  return new Error("By-the-way request cancelled");
}

/** Races an isolated text prompt against an AbortSignal without stopping the backend globally. */
export function abortTextPromptRace(
  signal: AbortSignal | undefined,
  onAbort: () => void | Promise<void>,
): { promise: Promise<never> | null; detach: () => void } {
  if (!signal) return { promise: null, detach: () => undefined };
  let handler: (() => void) | undefined;
  const promise = new Promise<never>((_, reject) => {
    handler = () => {
      // The hook is provider-owned. A synchronous throw or a rejected promise
      // must still settle the race with the cancellation, and must not escape
      // as an unhandled rejection from an event listener.
      let hook: Promise<unknown>;
      try {
        hook = Promise.resolve(onAbort());
      } catch (error: unknown) {
        logDebug("text prompt abort hook", error);
        hook = Promise.resolve();
      }
      void hook
        .catch((error: unknown) => {
          logDebug("text prompt abort hook", error);
        })
        .finally(() => reject(btwTextCancelled()));
    };
    signal.addEventListener("abort", handler, { once: true });
    if (signal.aborted) handler();
  });
  return {
    promise,
    detach: () => {
      if (handler) signal.removeEventListener("abort", handler);
    },
  };
}
