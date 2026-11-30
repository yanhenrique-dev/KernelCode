import { useState, useSyncExternalStore } from "react";
import { AlertCircle, X } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import {
  defaultModelId,
  findModel,
  getModelSnapshot,
  hasLiveCatalog,
  subscribeModels,
} from "../model/models";
import type { HarnessId } from "../model/session";
import { useModelSource } from "./modelSource";

const ACTION =
  "flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[12px] hover:bg-content/10 hover:text-content";

/**
 * Composer-level warning for a saved model the live catalog repaired. A
 * catalog that failed to load is a connection state, not a composer detail;
 * it lives in `ProviderConnectionBanner` above the field.
 */
export function ModelRepairNotice({
  harness,
  model,
  onUseModel,
}: {
  harness: HarnessId;
  model: string;
  onUseModel: (harness: HarnessId, model: string) => void;
}) {
  const { t } = useLocale();
  const source = useModelSource();
  useSyncExternalStore(subscribeModels, getModelSnapshot, getModelSnapshot);
  const [dismissed, setDismissed] = useState<string>();

  // Remote sessions carry their own catalog; this notice is local-only.
  if (source.id) return null;
  // Until a live catalog lands, every saved model can look absent against
  // the bundled fallback. The provider connection banner owns that state.
  if (!hasLiveCatalog(harness)) return null;

  // Display keeps a saved id even when the catalog drops it; this notice is
  // specifically about the catalog offering a different model in its place.
  if (!model || findModel(model)) return null;
  const fallbackId = defaultModelId(harness);
  const replacement = fallbackId ? findModel(fallbackId) : undefined;
  if (!replacement || replacement.id === model) return null;

  const key = `${harness}:${model}:${replacement.id}`;
  if (dismissed === key) return null;

  return (
    <div className="px-2 text-content/55" role="status" data-model-repair>
      <div className="relative z-0 flex min-h-8 items-center gap-2 rounded-t-[10px] border border-b-0 border-amber-400/25 bg-amber-400/10 px-2 py-1 text-[12px]">
        <AlertCircle aria-hidden className="size-3.5 shrink-0 text-amber-400" />
        <span className="min-w-0 flex-1 truncate">
          {t("composer.model_repaired", { model: replacement.name })}
        </span>
        <button
          type="button"
          className={ACTION}
          onClick={() => onUseModel(harness, replacement.id)}
        >
          {t("composer.model_repaired_use", { model: replacement.name })}
        </button>
        <button
          type="button"
          className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-content/10"
          aria-label={t("notice.dismiss")}
          onClick={() => setDismissed(key)}
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
