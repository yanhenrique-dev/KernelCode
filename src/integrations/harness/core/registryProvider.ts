import type { HarnessId } from "../../../features/sessions/model/session";
import type { GeneratedSessionTitle } from "../../../features/sessions/model/sessionTitle";
import type { PrContent } from "../../../features/source-control/model/gitText";
import type {
  ProviderConfigEntry,
  ProviderPlugin,
  SavedPermission,
} from "./types";
import type { TitleInput } from "./harnessAdapter";
import { getHarness, requireHarness } from "./harnessAdapter";
import type { HarnessSessionReconcile } from "./registryTypes";

/** The provider's own saved permission rules ("allow always"). */
export async function listHarnessSavedPermissions(
  harness: HarnessId,
  input: { cwd: string },
): Promise<SavedPermission[]> {
  const adapter = getHarness(harness);
  if (!adapter?.listSavedPermissions) return [];
  return adapter.listSavedPermissions(input);
}

/** Drop one saved permission rule. */
export async function removeHarnessSavedPermission(
  harness: HarnessId,
  input: { cwd: string; id: string },
): Promise<void> {
  const adapter = getHarness(harness);
  if (!adapter?.removeSavedPermission) return;
  await adapter.removeSavedPermission(input);
}

/** The config the provider reads for a directory, in precedence order. */
export async function listHarnessConfig(
  harness: HarnessId,
  input: { cwd: string },
): Promise<ProviderConfigEntry[]> {
  const adapter = getHarness(harness);
  if (!adapter?.listConfig) return [];
  return adapter.listConfig(input);
}

/** The plugins the provider loaded for a directory. */
export async function listHarnessPlugins(
  harness: HarnessId,
  input: { cwd: string },
): Promise<ProviderPlugin[]> {
  const adapter = getHarness(harness);
  if (!adapter?.listPlugins) return [];
  return adapter.listPlugins(input);
}

/** Ask the provider whether a plugin has a newer version. */
export async function checkHarnessPluginUpdates(
  harness: HarnessId,
  input: { cwd: string; target?: string },
): Promise<ProviderPlugin[]> {
  const adapter = getHarness(harness);
  if (!adapter?.checkPluginUpdates) return [];
  return adapter.checkPluginUpdates(input);
}

/** Update the named plugins. */
export async function updateHarnessPlugins(
  harness: HarnessId,
  input: { cwd: string; targets: string[] },
): Promise<void> {
  const adapter = getHarness(harness);
  if (!adapter?.updatePlugins) return;
  await adapter.updatePlugins(input);
}

/**
 * Validate restored provider bindings after a restart, keyed by KernelCode
 * session id. Harnesses without the optional method (and entries without a
 * binding) resolve to nothing, which the caller must treat as "no result,
 * keep the binding": only `state: "missing"` may clear one.
 */
export async function reconcileHarnessSessions(
  entries: ReadonlyArray<{
    harness: HarnessId;
    sessionId: string;
    providerSessionId?: string;
    cwd: string;
  }>,
): Promise<Map<string, HarnessSessionReconcile>> {
  const results = new Map<string, HarnessSessionReconcile>();
  await Promise.all(
    entries.map(async (entry) => {
      const adapter = getHarness(entry.harness);
      const providerSessionId = entry.providerSessionId?.trim();
      if (!adapter?.reconcileSession || !providerSessionId) return;
      try {
        const result = await adapter.reconcileSession({
          sessionId: entry.sessionId,
          providerSessionId,
          cwd: entry.cwd,
        });
        results.set(entry.sessionId, result);
      } catch {
        // A failed check never clears a binding; treat it as unreachable.
        results.set(entry.sessionId, { state: "offline", active: false });
      }
    }),
  );
  return results;
}

export async function generateHarnessTitle(
  harness: HarnessId,
  input: TitleInput,
): Promise<GeneratedSessionTitle | null> {
  const adapter = getHarness(harness);
  if (!adapter?.generateTitle) return null;
  return adapter.generateTitle(input);
}

export async function generateHarnessCommitMessage(
  harness: HarnessId,
  cwd: string,
  signal?: AbortSignal,
  paths?: readonly string[],
): Promise<string> {
  const adapter = requireHarness(harness);
  if (!adapter.generateCommitMessage) {
    throw new Error(`${harness} does not support commit message generation`);
  }
  signal?.throwIfAborted();
  return paths === undefined
    ? adapter.generateCommitMessage(cwd, signal)
    : adapter.generateCommitMessage(cwd, signal, paths);
}

export async function generateHarnessPrContent(
  harness: HarnessId,
  cwd: string,
): Promise<(PrContent & { base: string; head: string }) | null> {
  const adapter = getHarness(harness);
  if (!adapter?.generatePrContent) return null;
  return adapter.generatePrContent(cwd);
}

export async function generateHarnessBranchName(
  harness: HarnessId,
  cwd: string,
  message: string,
): Promise<string | null> {
  const adapter = getHarness(harness);
  if (!adapter?.generateBranchName) return null;
  return adapter.generateBranchName(cwd, message);
}
