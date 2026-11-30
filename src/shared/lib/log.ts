/**
 * Diagnostics that never reach the user. The packaged app runs without
 * devtools, so these still end at the console; one prefix keeps the app's own
 * lines greppable in a terminal or journal log and gives a single place to
 * attach a sink later. Arguments stay unformatted so a test can still read the
 * error object it passed.
 */
const PREFIX = "[kernelcode]";

export function logDebug(...args: unknown[]): void {
  console.debug(PREFIX, ...args);
}

export function logInfo(...args: unknown[]): void {
  console.info(PREFIX, ...args);
}

export function logWarn(...args: unknown[]): void {
  console.warn(PREFIX, ...args);
}

export function logError(...args: unknown[]): void {
  console.error(PREFIX, ...args);
}
