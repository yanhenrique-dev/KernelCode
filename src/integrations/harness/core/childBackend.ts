import { invoke as tauriInvoke } from "../../../platform/tauri/invoke";
import {
  listen as tauriListen,
  type UnlistenFn,
} from "../../../platform/tauri/events";

/** Process I/O is supplied by the desktop or a headless host. Provider
 * protocols never need to know which process owns their children. */
export interface ChildBackend {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(
    event: string,
    handler: (event: { payload: T }) => void,
  ): Promise<UnlistenFn>;
}

let backend: ChildBackend | undefined;

/** Installs the host adapter. The caller owns the "not while bridged" guard. */
export function installChildBackend(next: ChildBackend): void {
  backend = next;
}

export function hasChildBackend(): boolean {
  return backend !== undefined;
}

/** Provider-owned transcript files are read on the machine running the child. */
export function readHarnessTextFile(path: string): Promise<string> {
  return invokeChild(
    backend ? "harness_read_text_file" : "read_text_file",
    { path },
  );
}

export function invokeChild<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  return backend
    ? backend.invoke<T>(command, args)
    : tauriInvoke<T>(command, args);
}

export function listenChild<T>(
  event: string,
  handler: (event: { payload: T }) => void,
): Promise<UnlistenFn> {
  return backend ? backend.listen(event, handler) : tauriListen(event, handler);
}
