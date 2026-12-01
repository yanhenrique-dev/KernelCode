import { useCallback, useEffect, useState } from "react";
import {
  checkHarnessPluginUpdates,
  listHarnessConfig,
  listHarnessPlugins,
  updateHarnessPlugins,
} from "../../../integrations/harness/core/registry";
import type {
  ProviderConfigEntry,
  ProviderPlugin,
} from "../../../integrations/harness/core/types";
import { errorMessage } from "./formatError";
import { groupOpenCodePlugins } from "./OpenCodeSettingsModel";

/**
 * The OpenCode service state: the plugin and configuration lists, the busy
 * label, and the three actions that write. The view keeps only presentation.
 */
export function useOpenCodeSettings(cwd: string) {
  const [plugins, setPlugins] = useState<ProviderPlugin[] | null>(null);
  const [config, setConfig] = useState<ProviderConfigEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showNative, setShowNative] = useState(false);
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

  const toggleNative = useCallback(() => setShowNative((open) => !open), []);
  const groups = groupOpenCodePlugins(plugins);
  return {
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
    ...groups,
  };
}
