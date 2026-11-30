import { useState, useSyncExternalStore } from "react";
import { openUrl } from "../../../platform/tauri/opener";
import { AlertCircle, RefreshCw, X } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import {
  catalogFailureLabel,
  catalogStatus,
  getCatalogVersion,
  subscribeCatalog,
} from "../model/catalog";
import { refreshHarnessCatalogs } from "../../../integrations/harness/core/registry";
import { HARNESS_TITLE, type HarnessId } from "../model/session";
import {
  getModelSnapshot,
  hasProbedCatalog,
  subscribeModels,
} from "../model/models";
import { useModelSource } from "./modelSource";

const INSTALL_URLS: Record<HarnessId, string> = {
  opencode: "https://opencode.ai/docs/",
};

const ACTION =
  "shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-amber-200/90 hover:bg-amber-400/10";

/**
 * A failed model catalog used to live inside the composer, where it looked
 * like part of the input and its retry only repeated the same failure. This
 * strip sits above the field and, when the CLI is the missing piece, offers
 * an install link instead of a retry that cannot succeed.
 */
export function ProviderConnectionBanner({
  harness,
  onOpenSettings,
}: {
  harness: HarnessId;
  onOpenSettings?: () => void;
}) {
  const { t } = useLocale();
  const source = useModelSource();
  const [dismissed, setDismissed] = useState<string>();
  useSyncExternalStore(subscribeModels, getModelSnapshot, getModelSnapshot);
  useSyncExternalStore(
    subscribeCatalog,
    getCatalogVersion,
    getCatalogVersion,
  );

  if (source.id) return null;
  const status = catalogStatus(harness);
  // A saved list is not a live connection: it stays usable, but the strip
  // still reports that the probe could not refresh it.
  if (hasProbedCatalog(harness) || status.state !== "failed") return null;

  const key = `${harness}:${status.reason ?? "failed"}`;
  if (dismissed === key) return null;

  const missingCli = status.reason === "no-binary";
  const title = missingCli
    ? t("provider.connection.cli_missing_title", {
        harness: HARNESS_TITLE[harness],
      })
    : t("provider.connection.catalog_failed_title");
  const detail = missingCli
    ? t("provider.connection.cli_missing_body")
    : status.reason
      ? catalogFailureLabel(status.reason, t, harness)
      : "";
  return (
    <div
      role="region"
      aria-label={t("provider.connection.label")}
      data-provider-connection
      className="mx-1.5 mb-1.5"
    >
      <div className="flex items-center gap-2 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2 py-1.5 text-[12px]">
        <AlertCircle aria-hidden className="size-3.5 shrink-0 text-amber-400" />
        <div className="min-w-0 flex-1 leading-snug">
          <span className="font-medium text-content/85">{title}</span>{" "}
          <span className="text-content/55">{detail}</span>
        </div>
        {missingCli ? (
          <button
            type="button"
            className={ACTION}
            onClick={() => {
              void openUrl(INSTALL_URLS[harness]).catch(() => undefined);
            }}
          >
            {t("provider.connection.install")}
          </button>
        ) : (
          <button
            type="button"
            className={ACTION}
            onClick={() =>
              void refreshHarnessCatalogs([harness], { force: true })
            }
          >
            <RefreshCw aria-hidden className="mr-1 inline size-3" />
            {t("composer.catalog_retry")}
          </button>
        )}
        {onOpenSettings ? (
          <button type="button" className={ACTION} onClick={onOpenSettings}>
            {t("provider.connection.settings")}
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t("notice.dismiss")}
          className="grid size-5 shrink-0 place-items-center rounded-md text-content/45 hover:bg-amber-400/10 hover:text-content/70"
          onClick={() => setDismissed(key)}
        >
          <X aria-hidden className="size-3" />
        </button>
      </div>
    </div>
  );
}
