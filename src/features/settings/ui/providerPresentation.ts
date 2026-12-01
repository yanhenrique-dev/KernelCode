import type { Translate } from "../../../shared/lib/locale";
import type { modelsFor } from "../../sessions/model/models";

/** The scope value that means "no project override". */
export const GLOBAL_PROVIDER_SCOPE = "global";

export function modelCountLabel(count: number, t: Translate): string {
  return count === 1
    ? t("settings.providers.row.model_available_one", { count })
    : t("settings.providers.row.models_available_other", { count });
}

/** Upstream provider names are only useful when a harness has more than one. */
export function hasMultipleProviders(
  models: ReturnType<typeof modelsFor>,
): boolean {
  const providers = new Set<string>();
  for (const model of models) {
    // Models without an upstream provider form the harness's own group, so a
    // single API plan plus bundled models still reads as two sections.
    providers.add(model.provider?.id ?? `harness:${model.harness}`);
    if (providers.size > 1) return true;
  }
  return false;
}
