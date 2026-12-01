import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { OpenCodeSettingsConfigSection } from "./OpenCodeSettingsConfigSection";
import { OpenCodeSettingsPluginsSection } from "./OpenCodeSettingsPluginsSection";
import { OpenCodeSettingsStreamFilterSection } from "./OpenCodeSettingsStreamFilterSection";
import { useOpenCodeSettings } from "./OpenCodeSettingsState";

/**
 * What the OpenCode service loaded for this project: the plugins it
 * registered and the config files it reads, in precedence order. Config is
 * read-only here; only plugin updates are written.
 */
export function OpenCodeSettings({ cwd }: { cwd: string }): ReactNode {
  const { t } = useLocale();
  const {
    plugins,
    config,
    error,
    busy,
    showNative,
    toggleNative,
    refresh,
    checkUpdates,
    update,
    setError,
    userPlugins,
    nativePlugins,
    hasPackagePlugins,
    updateTargets,
  } = useOpenCodeSettings(cwd);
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

      <OpenCodeSettingsPluginsSection
        plugins={plugins}
        error={error}
        busy={busy}
        userPlugins={userPlugins}
        nativePlugins={nativePlugins}
        hasPackagePlugins={hasPackagePlugins}
        updateTargets={updateTargets}
        showNative={showNative}
        onToggleNative={toggleNative}
        onRefresh={() => void refresh()}
        onCheckUpdates={() => void checkUpdates()}
        onUpdate={(targets) => void update(targets)}
      />

      <OpenCodeSettingsStreamFilterSection />

      <OpenCodeSettingsConfigSection
        config={config}
        error={error}
        onError={setError}
      />
    </div>
  );
}
