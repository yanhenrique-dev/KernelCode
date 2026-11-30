import {
  HARNESSES,
  type HarnessId,
} from "../../features/sessions/model/harness";
import { refreshHarnessCatalogs } from "../../integrations/harness/core/registry";

/** Keep the splash bounded when a provider CLI hangs during discovery. */
const BOOT_CATALOG_TIMEOUT_MS = 10_000;

type BootCatalogDeps = {
  harnesses?: readonly HarnessId[];
  refresh?: (
    harnesses: readonly HarnessId[],
    options: { force: true; timeoutMs: number },
  ) => Promise<void>;
  timeoutMs?: number;
};

/**
 * Load every installed harness catalog before the first paint.
 *
 * The registry owns the cache, the probe and the failure state; this function
 * only decides which harnesses boot needs and how long the splash may wait.
 */
export async function prepareBootCatalogs(
  deps: BootCatalogDeps = {},
): Promise<HarnessId[]> {
  const harnesses = [...(deps.harnesses ?? HARNESSES)];
  if (harnesses.length === 0) return harnesses;

  const refresh = deps.refresh ?? refreshHarnessCatalogs;
  await refresh(harnesses, {
    force: true,
    timeoutMs: deps.timeoutMs ?? BOOT_CATALOG_TIMEOUT_MS,
  }).catch(() => undefined);
  return harnesses;
}
