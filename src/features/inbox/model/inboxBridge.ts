import { invoke } from "../../../platform/tauri/invoke";

/**
 * Transport seam for the Inbox provider adapters. Every provider model used to
 * import the Tauri bridge directly, so a transport change had to touch five
 * models and the board counted five `model -> bridge` edges. Keeping the single
 * `invoke` call here leaves the command names and arguments at their call sites
 * while making this file the only adapter that knows about the bridge.
 */
export function inboxInvoke<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  return invoke<T>(command, args);
}
