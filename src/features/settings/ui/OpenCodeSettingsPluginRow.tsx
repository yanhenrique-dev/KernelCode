import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Code } from "../../../shared/ui/icons";
import type { ProviderPlugin } from "../../../integrations/harness/core/types";
import { pluginLabel, sourceLabel, stateLabel } from "./OpenCodeSettingsModel";

export function OpenCodeSettingsPluginRow({
  plugin,
  busy,
  onUpdate,
}: {
  plugin: ProviderPlugin;
  busy: string | null;
  onUpdate: (target: string) => void;
}): ReactNode {
  const { t } = useLocale();
  const failed = plugin.state?.status === "failed";
  const outdated = Boolean(plugin.source.outdated);
  const updating = Boolean(plugin.source.updating);
  const name = pluginLabel(plugin);
  const target =
    plugin.source.target && plugin.source.target !== name
      ? plugin.source.target
      : null;
  const state =
    plugin.state?.status && plugin.state.status !== "active"
      ? stateLabel(plugin.state.status, t)
      : null;

  return (
    <div className="flex items-start gap-3 border-b border-content/5 px-4 py-3 last:border-b-0">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-content/[0.05] ring-1 ring-inset ring-content/[0.06]">
        <Code aria-hidden className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-[13px] font-medium text-content">
            {name}
          </span>
          {failed ? (
            <span className="rounded-full border border-red-500/25 bg-red-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-red-400">
              {t("settings.opencode.status_failed")}
            </span>
          ) : null}
          {outdated ? (
            <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-400">
              {t("settings.opencode.status_outdated")}
            </span>
          ) : null}
          {state ? (
            <span className="rounded-full border border-content/10 bg-content/[0.06] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-content/50">
              {state}
            </span>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-content/45">
          <span>{sourceLabel(plugin, t)}</span>
          {plugin.source.version ? (
            <>
              <span className="text-content/20">·</span>
              <span>{plugin.source.version}</span>
            </>
          ) : null}
          {target ? (
            <>
              <span className="text-content/20">·</span>
              <span className="min-w-0 truncate" title={target}>
                {target}
              </span>
            </>
          ) : null}
        </div>
        {plugin.state?.error ? (
          <div className="mt-0.5 font-mono text-[11px] leading-relaxed text-red-400/80">
            {plugin.state.error}
          </div>
        ) : null}
        {plugin.source.path ? (
          <div
            className="truncate text-[11px] text-content/35"
            title={plugin.source.path}
          >
            {plugin.source.path}
          </div>
        ) : null}
      </div>
      {outdated && plugin.source.target ? (
        <button
          type="button"
          onClick={() => onUpdate(plugin.id)}
          disabled={busy !== null || updating}
          className="rounded-md border border-stroke px-2 py-1 text-xs hover:bg-content/5 disabled:opacity-50"
        >
          {updating
            ? t("settings.opencode.updating")
            : t("settings.opencode.update")}
        </button>
      ) : null}
    </div>
  );
}

export function OpenCodeSettingsNativePluginRow({
  plugin,
}: {
  plugin: ProviderPlugin;
}): ReactNode {
  const { t } = useLocale();
  const failed = plugin.state?.status === "failed";
  return (
    <div className="flex items-center gap-2.5 border-b border-content/5 px-4 py-2 last:border-b-0">
      <span
        aria-hidden
        className={`size-1.5 shrink-0 rounded-full ${
          failed ? "bg-red-400" : "bg-content/20"
        }`}
      />
      <span
        className="min-w-0 flex-1 truncate font-mono text-[11px] text-content/55"
        title={plugin.id}
      >
        {plugin.id}
      </span>
      {failed ? (
        <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-red-400">
          {t("settings.opencode.status_failed")}
        </span>
      ) : (
        <span className="shrink-0 text-[10px] uppercase tracking-wide text-content/30">
          {t("settings.opencode.source.builtin")}
        </span>
      )}
    </div>
  );
}
