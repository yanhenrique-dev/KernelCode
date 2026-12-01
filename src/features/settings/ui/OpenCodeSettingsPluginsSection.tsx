import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { ChevronRight, Puzzle, RefreshCw } from "../../../shared/ui/icons";
import type { ProviderPlugin } from "../../../integrations/harness/core/types";
import {
  OpenCodeSettingsNativePluginRow,
  OpenCodeSettingsPluginRow,
} from "./OpenCodeSettingsPluginRow";

export function OpenCodeSettingsPluginsSection({
  plugins,
  error,
  busy,
  userPlugins,
  nativePlugins,
  hasPackagePlugins,
  updateTargets,
  showNative,
  onToggleNative,
  onRefresh,
  onCheckUpdates,
  onUpdate,
}: {
  plugins: ProviderPlugin[] | null;
  error: string | null;
  busy: string | null;
  userPlugins: ProviderPlugin[];
  nativePlugins: ProviderPlugin[];
  hasPackagePlugins: boolean;
  updateTargets: string[];
  showNative: boolean;
  onToggleNative: () => void;
  onRefresh: () => void;
  onCheckUpdates: () => void;
  onUpdate: (targets: string[]) => void;
}): ReactNode {
  const { t } = useLocale();
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">
            {t("settings.opencode.plugins")}
          </h2>
          <p className="mt-1 text-xs text-content/55">
            {t("settings.opencode.plugins_description")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={busy !== null}
            className="flex items-center gap-1.5 rounded-md border border-stroke px-3 py-1.5 text-xs hover:bg-content/5 disabled:opacity-50"
          >
            <RefreshCw aria-hidden className="size-3.5" />
            {t("settings.opencode.refresh")}
          </button>
          {hasPackagePlugins ? (
            <button
              type="button"
              onClick={onCheckUpdates}
              disabled={busy !== null}
              className="rounded-md border border-stroke px-3 py-1.5 text-xs hover:bg-content/5 disabled:opacity-50"
            >
              {t("settings.opencode.check_updates")}
            </button>
          ) : null}
          {updateTargets.length > 0 ? (
            <button
              type="button"
              onClick={() => onUpdate(updateTargets)}
              disabled={busy !== null}
              className="rounded-md border border-stroke px-3 py-1.5 text-xs hover:bg-content/5 disabled:opacity-50"
            >
              {t("settings.opencode.update_all")}
            </button>
          ) : null}
        </div>
      </div>

      {plugins === null && !error ? (
        <p role="status" className="text-sm text-content/55">
          {t("settings.opencode.loading")}
        </p>
      ) : plugins && userPlugins.length === 0 ? (
        <div className="rounded-xl border border-dashed border-content/10 px-4 py-7 text-center">
          <Puzzle aria-hidden className="mx-auto size-5 text-content/20" />
          <p className="mt-2 text-[13px] font-medium">
            {t("settings.opencode.plugins_empty")}
          </p>
          <p className="mx-auto mt-1 max-w-[34rem] text-xs leading-5 text-content/45">
            {t("settings.opencode.plugins_empty_description")}
          </p>
        </div>
      ) : plugins ? (
        <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
          {userPlugins.map((plugin) => (
            <OpenCodeSettingsPluginRow
              key={plugin.id || plugin.source.target || plugin.source.path}
              plugin={plugin}
              busy={busy}
              onUpdate={(target) => onUpdate([target])}
            />
          ))}
        </div>
      ) : null}

      {nativePlugins.length > 0 ? (
        <div className="space-y-2">
          <button
            type="button"
            aria-expanded={showNative}
            onClick={onToggleNative}
            className="flex items-center gap-1.5 text-xs text-content/45 hover:text-content/70"
          >
            <ChevronRight
              aria-hidden
              className={`size-3.5 transition-transform ${showNative ? "rotate-90" : ""}`}
            />
            {showNative
              ? t("settings.opencode.native_hide")
              : t("settings.opencode.native_show", {
                  count: nativePlugins.length,
                })}
          </button>
          {showNative ? (
            <div className="max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-content/10 bg-content/3">
              {nativePlugins.map((plugin) => (
                <OpenCodeSettingsNativePluginRow
                  key={plugin.id}
                  plugin={plugin}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="text-xs text-content/45">
        {t("settings.opencode.update_hint")}
      </p>
    </section>
  );
}
