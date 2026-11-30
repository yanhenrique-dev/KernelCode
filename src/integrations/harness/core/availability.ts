import type { HarnessId } from "../../../features/sessions/model/session";
import { HARNESSES } from "../../../features/sessions/model/session";
import { t, type Translate } from "../../../shared/lib/locale";
import { resolveOpenCodeBinary } from "./child";
import { isLiveHarness } from "./registry";
import {
  emitHarnessAvailability,
  harnessAvailabilityProbedAt,
  markHarnessAvailabilityProbed,
  setHarnessAvailability,
  type HarnessAvailability,
} from "./availabilityState";

const enTranslate: Translate = (key, vars) => t("en", key, vars);

export type { HarnessAvailability } from "./availabilityState";
export {
  getHarnessAvailabilitySnapshot,
  hasProbedHarnessAvailability,
  isHarnessAvailable,
  subscribeHarnessAvailability,
} from "./availabilityState";

/**
 * We only ever check whether the binary exists, never whether it is
 * authenticated, so the hint must not blame a login.
 */
const CLI: Readonly<Record<HarnessId, { name: string; install?: string }>> = {
  opencode: { name: "OpenCode CLI" },
};

function resolveHarnessBinary(_id: HarnessId): Promise<unknown> {
  return resolveOpenCodeBinary();
}

let inflight: Promise<void> | null = null;

/**
 * A probe stats ~100 paths across the resolvers. The model picker and the
 * providers pane both probe on open, so without a TTL every open pays for it
 * again to learn what it already knows. Installing a CLI mid-session is rare,
 * and `force` covers it.
 */
const PROBE_TTL_MS = 30_000;

export function harnessUnavailableHint(
  id: HarnessId,
  tr: Translate = enTranslate,
): string {
  const { name, install } = CLI[id];
  const how = install ? ` (\`${install}\`)` : "";
  return tr("availability.hint", { name, how });
}

export function probeHarnessAvailability(options?: {
  force?: boolean;
}): Promise<void> {
  if (inflight) return inflight;
  const lastProbe = harnessAvailabilityProbedAt();
  if (
    !options?.force &&
    lastProbe > 0 &&
    Date.now() - lastProbe < PROBE_TTL_MS
  ) {
    return Promise.resolve();
  }
  inflight = Promise.all(
    HARNESSES.map(async (id) => {
      if (!isLiveHarness(id)) return [id, false] as const;
      try {
        await resolveHarnessBinary(id);
        return [id, true] as const;
      } catch {
        return [id, false] as const;
      }
    }),
  )
    .then((entries) => {
      const next = {} as HarnessAvailability;
      for (const [id, ok] of entries) next[id] = ok;
      setHarnessAvailability(next);
      emitHarnessAvailability();
    })
    .finally(() => {
      markHarnessAvailabilityProbed();
      inflight = null;
    });
  return inflight;
}
