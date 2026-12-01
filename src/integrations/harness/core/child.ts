import { invokeCommand } from "../../../platform/tauri/commands";
import {
  runtimeProviderBinaryPath,
  type ConfigurableBinaryProvider,
} from "../../../features/providers/data/providerBinaryPaths";
import { harnessMessage } from "./messages";
import {
  hasChildBackend,
  installChildBackend,
  invokeChild,
  type ChildBackend,
} from "./childBackend";
import { disposeHarnessBridge, hasChildBridgeActivity } from "./childBridge";
import {
  clearChildEventState,
  exitHandlers,
  livePid,
  ownedChildren,
  pendingExit,
  unwatchChild,
} from "./childEvents";

export type { ChildBackend } from "./childBackend";
export { readHarnessTextFile } from "./childBackend";
export {
  acquireHarnessBridge,
  startHarnessBridge,
} from "./childBridge";
export {
  bindOpenCodeService,
  closeHarnessSse,
  harnessHttp,
  openHarnessSse,
} from "./childService";
export {
  isCurrentChildExit,
  unwatchChild,
  unwatchSse,
  watchChild,
  watchSse,
  type SseEndContext,
} from "./childEvents";

export function configureChildBackend(next: ChildBackend): void {
  if (hasChildBridgeActivity())
    throw new Error(harnessMessage("harness.child_backend_unconfigured"));
  installChildBackend(next);
}

export function hasHeadlessChildBackend(): boolean {
  return hasChildBackend();
}

export async function spawnChild(
  sessionId: string,
  command: string,
  args: string[],
  cwd: string,
  account?: { provider: "opencode"; id: string },
  binaryProvider?: ConfigurableBinaryProvider,
): Promise<void> {
  livePid.delete(sessionId);
  pendingExit.delete(sessionId);
  ownedChildren.add(sessionId);
  const binaryPath = binaryProvider
    ? runtimeProviderBinaryPath(binaryProvider)
    : undefined;
  const pid = await invokeChild<number>("harness_spawn", {
    sessionId,
    command,
    args,
    cwd,
    account,
    binaryProvider,
    binaryPath,
  });
  if (typeof pid !== "number" || pid <= 0) return;
  livePid.set(sessionId, pid);
  const exits = pendingExit.get(sessionId);
  pendingExit.delete(sessionId);
  const exited = exits?.find((event) => event.pid === pid);
  if (!exited) return;
  livePid.delete(sessionId);
  exitHandlers.get(sessionId)?.(exited.code);
}

export function writeChild(sessionId: string, line: string): Promise<void> {
  return invokeChild("harness_write", { sessionId, line });
}

export function killChild(sessionId: string): Promise<void> {
  livePid.delete(sessionId);
  pendingExit.delete(sessionId);
  unwatchChild(sessionId);
  return invokeCommand("harness_kill", { sessionId });
}

export function killAllChildren(): Promise<void> {
  clearChildEventState();
  return invokeChild("harness_kill_all");
}

type ResolvedHarnessBinary = { path: string; args?: string[] };

/**
 * Binary discovery stats a set of candidate paths through the native bridge.
 * A turn, a catalog probe and a text prompt can ask for the same binary at the
 * same time; share the in-flight invoke without keeping a stale path alive
 * after it settles.
 */
const binaryResolutions = new Map<string, Promise<ResolvedHarnessBinary>>();

async function resolveHarnessBinaryNow(
  provider: ConfigurableBinaryProvider,
  binaryPath?: string | null,
): Promise<ResolvedHarnessBinary> {
  const configuredPath =
    binaryPath === undefined
      ? runtimeProviderBinaryPath(provider)
      : binaryPath?.trim();
  if (configuredPath) {
    return invokeChild("harness_resolve_configured", {
      provider,
      binaryPath: configuredPath,
    });
  }
  const command: Record<ConfigurableBinaryProvider, string> = {
    opencode: "harness_resolve_opencode",
  };
  return invokeChild(command[provider]);
}

function resolveHarnessBinary(
  provider: ConfigurableBinaryProvider,
  binaryPath?: string | null,
): Promise<ResolvedHarnessBinary> {
  const key = `${provider}\0${binaryPath ?? ""}`;
  const pending = binaryResolutions.get(key);
  if (pending) return pending;
  const resolution = resolveHarnessBinaryNow(provider, binaryPath).finally(
    () => {
      if (binaryResolutions.get(key) === resolution) {
        binaryResolutions.delete(key);
      }
    },
  );
  binaryResolutions.set(key, resolution);
  return resolution;
}

export function resolveOpenCodeBinary(
  binaryPath?: string | null,
): Promise<{ path: string }> {
  return resolveHarnessBinary("opencode", binaryPath);
}

export type HarnessBinaryInspection = {
  path: string;
  version?: string;
  error?: string;
};

export function inspectHarnessBinary(
  provider: ConfigurableBinaryProvider,
  binaryPath?: string | null,
): Promise<HarnessBinaryInspection> {
  return resolveHarnessBinary(provider, binaryPath).then(async (resolved) => {
    try {
      const version = (
        await execChild(
          resolved.path,
          ["--version"],
          undefined,
          provider,
          binaryPath,
        )
      ).trim();
      return /\d+\.\d+\.\d+/.test(version)
        ? { path: resolved.path, version }
        : {
            path: resolved.path,
            error: harnessMessage("harness.cli_no_version"),
          };
    } catch (error) {
      return {
        path: resolved.path,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  });
}

/** Runs the CLI's own self-update against the binary KernelCode uses. */
export async function updateHarnessCli(
  provider: ConfigurableBinaryProvider,
): Promise<void> {
  const resolved = await resolveHarnessBinary(provider);
  await invokeChild("harness_update", {
    command: resolved.path,
    binaryProvider: provider,
    binaryPath: runtimeProviderBinaryPath(provider),
  });
}

export function execChild(
  command: string,
  args: string[],
  cwd?: string,
  binaryProvider?: ConfigurableBinaryProvider,
  binaryPathOverride?: string | null,
): Promise<string> {
  const binaryPath =
    binaryPathOverride === undefined && binaryProvider
      ? runtimeProviderBinaryPath(binaryProvider)
      : binaryPathOverride;
  return invokeChild("harness_exec", {
    command,
    args,
    cwd,
    binaryProvider,
    binaryPath,
  });
}

if (import.meta.hot) {
  import.meta.hot.dispose(disposeHarnessBridge);
}
