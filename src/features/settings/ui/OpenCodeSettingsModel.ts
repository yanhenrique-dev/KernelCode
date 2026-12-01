import type { LocaleKey, Translate } from "../../../shared/lib/locale";
import type { ProviderPlugin } from "../../../integrations/harness/core/types";

const STATE_LABELS: Record<string, LocaleKey> = {
  active: "settings.opencode.state.active",
  pending: "settings.opencode.state.pending",
  loading: "settings.opencode.state.loading",
  failed: "settings.opencode.state.failed",
  disabled: "settings.opencode.state.disabled",
};

export function isBuiltinPlugin(plugin: ProviderPlugin): boolean {
  return plugin.source.type.toLowerCase() === "builtin";
}

export function isPackagePlugin(plugin: ProviderPlugin): boolean {
  return (
    plugin.source.type.toLowerCase() === "package" &&
    Boolean(plugin.source.target)
  );
}

export function sourceLabel(plugin: ProviderPlugin, tr: Translate): string {
  const type = plugin.source.type.toLowerCase();
  if (type === "package") return tr("settings.opencode.source.package");
  if (type === "local" || type === "file") {
    return tr("settings.opencode.source.local");
  }
  return tr("settings.opencode.source.other");
}

export function stateLabel(status: string, tr: Translate): string {
  const key = STATE_LABELS[status.toLowerCase()];
  return key ? tr(key) : status;
}

export function pluginLabel(plugin: ProviderPlugin): string {
  const raw = plugin.id || plugin.source.target || plugin.source.path || "";
  if (raw.startsWith("/")) return raw.split("/").filter(Boolean).pop() ?? raw;
  return raw;
}

/** Built-ins are OpenCode internals (tools, providers, config loaders), so
 *  they are not "plugins the user installed". */
export function groupOpenCodePlugins(plugins: ProviderPlugin[] | null) {
  const allPlugins = plugins ?? [];
  const userPlugins = allPlugins.filter((plugin) => !isBuiltinPlugin(plugin));
  const nativePlugins = allPlugins.filter(isBuiltinPlugin);
  const hasPackagePlugins = userPlugins.some(isPackagePlugin);
  const updateTargets = userPlugins
    .filter((plugin) => plugin.source.outdated && plugin.source.target)
    .map((plugin) => plugin.id);
  return { userPlugins, nativePlugins, hasPackagePlugins, updateTargets };
}
