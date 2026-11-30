import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { LocaleKey, Translate } from "../../../shared/lib/locale";
import {
  ChevronRight,
  Code,
  File,
  Folder,
  Puzzle,
  RefreshCw,
} from "../../../shared/ui/icons";
import { revealPath } from "../../../platform/tauri/fs";
import {
  checkHarnessPluginUpdates,
  listHarnessConfig,
  listHarnessPlugins,
  updateHarnessPlugins,
} from "../../../integrations/harness/core/registry";
import { Row, Toggle } from "./controls";
import { errorMessage } from "./formatError";
import {
  loadOpenCodeSseFilter,
  saveOpenCodeSseFilter,
} from "../model/prefs";
import type {
  ProviderConfigEntry,
  ProviderPlugin,
} from "../../../integrations/harness/core/types";

const STATE_LABELS: Record<string, LocaleKey> = {
  active: "settings.opencode.state.active",
  pending: "settings.opencode.state.pending",
  loading: "settings.opencode.state.loading",
  failed: "settings.opencode.state.failed",
  disabled: "settings.opencode.state.disabled",
};

function isBuiltinPlugin(plugin: ProviderPlugin): boolean {
  return plugin.source.type.toLowerCase() === "builtin";
}

function isPackagePlugin(plugin: ProviderPlugin): boolean {
  return (
    plugin.source.type.toLowerCase() === "package" && Boolean(plugin.source.target)
  );
}

function sourceLabel(plugin: ProviderPlugin, tr: Translate): string {
  const type = plugin.source.type.toLowerCase();
  if (type === "package") return tr("settings.opencode.source.package");
  if (type === "local" || type === "file") {
    return tr("settings.opencode.source.local");
  }
  return tr("settings.opencode.source.other");
}

function stateLabel(status: string, tr: Translate): string {
  const key = STATE_LABELS[status.toLowerCase()];
  return key ? tr(key) : status;
}

/**
 * What the OpenCode service loaded for this project: the plugins it
 * registered and the config files it reads, in precedence order. Config is
 * read-only here; only plugin updates are written.
 */
export function OpenCodeSettings({ cwd }: { cwd: string }): ReactNode {
  const { t } = useLocale();
  const [plugins, setPlugins] = useState<ProviderPlugin[] | null>(null);
  const [config, setConfig] = useState<ProviderConfigEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showNative, setShowNative] = useState(false);
  const [sseFilter, setSseFilter] = useState(() => loadOpenCodeSseFilter());
  const load = useCallback(
    async (signal?: { cancelled: boolean }) => {
      const [loadedPlugins, loadedConfig] = await Promise.all([
        listHarnessPlugins("opencode", { cwd }),
        listHarnessConfig("opencode", { cwd }),
      ]);
      if (signal?.cancelled) return;
      setPlugins(loadedPlugins);
      setConfig(loadedConfig);
    },
    [cwd],
  );

  useEffect(() => {
    const signal = { cancelled: false };
    setPlugins(null);
    setConfig(null);
    setError(null);
    load(signal).catch((cause: unknown) => {
      if (signal.cancelled) return;
      setError(errorMessage(cause));
    });
    return () => {
      signal.cancelled = true;
    };
  }, [load]);

  const refresh = useCallback(async () => {
    setBusy("refresh");
    setError(null);
    try {
      await load();
    } catch (cause: unknown) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }, [load]);

  const checkUpdates = useCallback(async () => {
    setBusy("check");
    setError(null);
    try {
      const updated = await checkHarnessPluginUpdates("opencode", { cwd });
      setPlugins(updated);
    } catch (cause: unknown) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }, [cwd]);

  const update = useCallback(
    async (targets: string[]) => {
      if (targets.length === 0) return;
      setBusy(targets.length === 1 ? `update:${targets[0]}` : "update:all");
      setError(null);
      try {
        await updateHarnessPlugins("opencode", { cwd, targets });
        await load();
      } catch (cause: unknown) {
        setError(errorMessage(cause));
      } finally {
        setBusy(null);
      }
    },
    [cwd, load],
  );

  const allPlugins = plugins ?? [];
  // Built-ins are OpenCode internals (tools, providers, config loaders), so
  // they are not "plugins the user installed".
  const userPlugins = allPlugins.filter((plugin) => !isBuiltinPlugin(plugin));
  const nativePlugins = allPlugins.filter(isBuiltinPlugin);
  const hasPackagePlugins = userPlugins.some(isPackagePlugin);
  const updateTargets = userPlugins
    .filter((plugin) => plugin.source.outdated && plugin.source.target)
    .map((plugin) => plugin.id);
  return (
    <div className="space-y-6">
      {error ? (
        <p
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400"
        >
          {t("settings.opencode.error", { detail: error })}
        </p>
      ) : null}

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
              onClick={() => void refresh()}
              disabled={busy !== null}
              className="flex items-center gap-1.5 rounded-md border border-stroke px-3 py-1.5 text-xs hover:bg-content/5 disabled:opacity-50"
            >
              <RefreshCw aria-hidden className="size-3.5" />
              {t("settings.opencode.refresh")}
            </button>
            {hasPackagePlugins ? (
              <button
                type="button"
                onClick={() => void checkUpdates()}
                disabled={busy !== null}
                className="rounded-md border border-stroke px-3 py-1.5 text-xs hover:bg-content/5 disabled:opacity-50"
              >
                {t("settings.opencode.check_updates")}
              </button>
            ) : null}
            {updateTargets.length > 0 ? (
              <button
                type="button"
                onClick={() => void update(updateTargets)}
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
              <PluginRow
                key={plugin.id || plugin.source.target || plugin.source.path}
                plugin={plugin}
                busy={busy}
                onUpdate={(target) => void update([target])}
              />
            ))}
          </div>
        ) : null}

        {nativePlugins.length > 0 ? (
          <div className="space-y-2">
            <button
              type="button"
              aria-expanded={showNative}
              onClick={() => setShowNative((open) => !open)}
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
                  <NativePluginRow key={plugin.id} plugin={plugin} />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <p className="text-xs text-content/45">
          {t("settings.opencode.update_hint")}
        </p>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold">
            {t("settings.opencode.stream_filter.title")}
          </h2>
          <p className="mt-1 text-xs text-content/55">
            {t("settings.opencode.stream_filter.description")}
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
          <Row
            id="opencode-stream-filter"
            label={t("settings.opencode.stream_filter.label")}
            description={t("settings.opencode.stream_filter.row_description")}
            divider={false}
          >
            <Toggle
              label={t("settings.opencode.stream_filter.label")}
              on={sseFilter}
              onChange={(on) => setSseFilter(saveOpenCodeSseFilter(on))}
            />
          </Row>
        </div>
      </section>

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
                      setError(errorMessage(cause)),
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
    </div>
  );
}

function pluginLabel(plugin: ProviderPlugin): string {
  const raw = plugin.id || plugin.source.target || plugin.source.path || "";
  if (raw.startsWith("/")) return raw.split("/").filter(Boolean).pop() ?? raw;
  return raw;
}

function PluginRow({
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

function NativePluginRow({ plugin }: { plugin: ProviderPlugin }): ReactNode {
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
