import type { UnlistenFn } from "../../../platform/tauri/events";
import { listenChild } from "./childBackend";
import {
  clearChildEventState,
  dispatchChildExit,
  dispatchChildSse,
  dispatchChildSseEnd,
  dispatchChildStderr,
  dispatchChildStdout,
  type ExitPayload,
  type LinePayload,
  type LinesPayload,
  type SseEndPayload,
  type SsePayload,
} from "./childEvents";
import { TAURI_EVENTS } from "../../../shared/lib/tauriEvents";

let bridge: Promise<UnlistenFn[]> | null = null;
let bridgeAttempt: symbol | null = null;
let users = 0;
let teardownTimer: ReturnType<typeof setTimeout> | undefined;

/** The backend cannot be replaced while listeners or consumers are attached. */
export function hasChildBridgeActivity(): boolean {
  return bridge !== null || users > 0;
}

function ensureBridge() {
  if (bridge) return;
  let failed = false;
  const installed: UnlistenFn[] = [];
  const register = (pending: Promise<UnlistenFn>) =>
    pending.then((unlisten) => {
      if (failed) {
        unlisten();
        return () => undefined;
      }
      installed.push(unlisten);
      return unlisten;
    });
  const attempt = Symbol("bridge-installation");
  bridgeAttempt = attempt;
  const installation = Promise.all([
    register(
      listenChild<LinesPayload>(TAURI_EVENTS.HARNESS_STDOUT, (event) => {
        dispatchChildStdout(event.payload);
      }),
    ),
    register(
      listenChild<LinePayload>(TAURI_EVENTS.HARNESS_STDERR, (event) => {
        dispatchChildStderr(event.payload);
      }),
    ),
    register(
      listenChild<ExitPayload>(TAURI_EVENTS.HARNESS_EXIT, (event) => {
        dispatchChildExit(event.payload);
      }),
    ),
    register(
      listenChild<SsePayload>(TAURI_EVENTS.HARNESS_SSE, (event) => {
        dispatchChildSse(event.payload);
      }),
    ),
    register(
      listenChild<SseEndPayload>(TAURI_EVENTS.HARNESS_SSE_END, (event) => {
        dispatchChildSseEnd(event.payload);
      }),
    ),
  ]).catch((error: unknown) => {
    failed = true;
    installed.splice(0).forEach((unlisten) => unlisten());
    if (bridgeAttempt === attempt) {
      bridge = null;
      bridgeAttempt = null;
    }
    throw error;
  });
  void installation.catch(() => undefined);
  bridge = installation;
}

function teardownBridge() {
  const pending = bridge;
  bridge = null;
  bridgeAttempt = null;
  clearChildEventState();
  void pending?.then((fns) => fns.forEach((fn) => fn())).catch(() => undefined);
}

export function startHarnessBridge(): () => void {
  users += 1;
  if (teardownTimer) {
    clearTimeout(teardownTimer);
    teardownTimer = undefined;
  }
  ensureBridge();
  let released = false;
  return () => {
    // Consumers may share one bridge and clean up more than once; a second
    // release must not tear it down under a consumer that still uses it.
    if (released) return;
    released = true;
    users -= 1;
    if (users > 0) return;
    users = 0;
    teardownTimer = setTimeout(() => {
      teardownTimer = undefined;
      if (users === 0) teardownBridge();
    }, 0);
  };
}

export async function acquireHarnessBridge(): Promise<() => void> {
  const release = startHarnessBridge();
  const installation = bridge;
  try {
    await installation;
    return release;
  } catch (error) {
    release();
    throw error;
  }
}

export function disposeHarnessBridge(): void {
  users = 0;
  if (teardownTimer) {
    clearTimeout(teardownTimer);
    teardownTimer = undefined;
  }
  teardownBridge();
}
