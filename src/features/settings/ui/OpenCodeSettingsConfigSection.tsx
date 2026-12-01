import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { File, Folder } from "../../../shared/ui/icons";
import { revealPath } from "../../../platform/tauri/fs";
import type { ProviderConfigEntry } from "../../../integrations/harness/core/types";
import { errorMessage } from "./formatError";

export function OpenCodeSettingsConfigSection({
  config,
  error,
  onError,
}: {
  config: ProviderConfigEntry[] | null;
  error: string | null;
  onError: (message: string) => void;
}): ReactNode {
  const { t } = useLocale();
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">
          {t("settings.opencode.config")}
        </h2>
        <p className="mt-1 text-xs text-content/55">
          {t("settings.opencode.config_description")}
        </p>
      </div>

      {config === null && !error ? (
        <p role="status" className="text-sm text-content/55">
          {t("settings.opencode.loading")}
        </p>
      ) : config && config.length === 0 ? (
        <p className="rounded-md border border-stroke px-3 py-3 text-sm text-content/60">
          {t("settings.opencode.config_empty")}
        </p>
      ) : config ? (
        <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
          {config.map((entry) => (
            <div
              key={`${entry.type}:${entry.path}`}
              className="flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3.5 last:border-b-0"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-content/[0.05] ring-1 ring-inset ring-content/[0.06]">
                {entry.type === "directory" ? (
                  <Folder aria-hidden className="size-3.5" />
                ) : (
                  <File aria-hidden className="size-3.5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-content">
                  {entry.path.split("/").filter(Boolean).pop() ?? entry.path}
                </div>
                <div className="mt-1 text-[12px] text-content/45">
                  {t(
                    entry.type === "directory"
                      ? "settings.opencode.config_directory"
                      : "settings.opencode.config_document",
                  )}
                  {entry.type === "document"
                    ? ` · ${t("settings.opencode.config_keys", {
                        count: Object.keys(entry.info).length,
                      })}`
                    : null}
                </div>
                <div
                  className="truncate text-[11px] text-content/35"
                  title={entry.path}
                >
                  {entry.path}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  void revealPath(entry.path).catch((cause: unknown) =>
                    onError(errorMessage(cause)),
                  )
                }
                className="rounded-md border border-stroke px-2 py-1 text-xs hover:bg-content/5"
              >
                {t("settings.opencode.reveal")}
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <p className="text-xs text-content/45">
        {t("settings.opencode.config_readonly")}
      </p>
    </section>
  );
}
