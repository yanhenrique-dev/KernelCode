import type { HarnessId } from "../../../features/sessions/model/session";
import {
  applyCatalogCache,
  beginCatalogLoad,
  catalogEntry,
  failCatalog,
  isCatalogStale,
} from "../../../features/sessions/model/catalog";
import { setHarnessModels } from "../../../features/sessions/model/models";
import { logDebug } from "../../../shared/lib/log";
import { CatalogError } from "./catalogError";
import { listHarnesses, type HarnessAdapter } from "./harnessAdapter";

/**
 * Catalog probe orchestration. The registry owns cache, status and model
 * publication; adapters only read the provider and return the list.
 */
/** Guards against overlapping refreshes of the same catalog (e.g. a double
 * click on the picker's retry button fires two `force` refreshes). */
const catalogsInflight = new Set<HarnessId>();
const CATALOG_TIMEOUT_MS = 30_000;

function withCatalogTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
  harness: HarnessId,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<T>((_resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new CatalogError(
              "probe-failed",
              `${harness} catalog probe timed out`,
            ),
          ),
        timeoutMs,
      );
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/** `force` marks an explicit user action (opening the model dropdown).
 * Routine refreshes skip a live catalog until its cached copy is past the TTL;
 * an expired entry re-probes so a CLI update cannot leave the picker on a stale
 * id scheme. */
function shouldProbeCatalog(
  adapter: HarnessAdapter,
  force: boolean | undefined,
): boolean {
  if (force) return true;
  return (
    catalogEntry(adapter.id).source !== "live" || isCatalogStale(adapter.id)
  );
}

/**
 * Probe model lists only for the harnesses the caller actually needs.
 * The registry owns cache, status and model publication; adapters just read
 * the provider and return the list.
 */
export async function refreshHarnessCatalogs(
  ids: Iterable<HarnessId>,
  options?: { force?: boolean; timeoutMs?: number },
): Promise<void> {
  const wanted = new Set(ids);
  if (wanted.size === 0) return;
  applyCatalogCache();
  await Promise.all(
    [...listHarnesses()]
      .filter((adapter) => wanted.has(adapter.id))
      .map(async (adapter) => {
        if (!adapter.loadCatalog) return;
        if (!shouldProbeCatalog(adapter, options?.force)) return;
        if (catalogsInflight.has(adapter.id)) return;
        catalogsInflight.add(adapter.id);
        beginCatalogLoad(adapter.id);
        try {
          const result = await withCatalogTimeout(
            adapter.loadCatalog(),
            options?.timeoutMs ?? CATALOG_TIMEOUT_MS,
            adapter.id,
          );
          if (result.models.length === 0) {
            throw new CatalogError(
              "models-empty",
              `${adapter.id} returned no models`,
            );
          }
          setHarnessModels(adapter.id, result.models, result.defaultId);
        } catch (error: unknown) {
          logDebug(`${adapter.id} catalog`, error);
          failCatalog(
            adapter.id,
            error instanceof CatalogError ? error.reason : "probe-failed",
          );
        } finally {
          catalogsInflight.delete(adapter.id);
        }
      }),
  );
}
