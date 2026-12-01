import { useEffect, useState } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { loadAutostart, saveAutostart } from "../data/autostart";
import {
  loadPowerPrefs,
  POWER_DEFAULT,
  savePowerPrefs,
  type PowerPrefs,
} from "../data/power";
import { Group, Row, Toggle } from "./controls";
import { useOptimisticPrefs } from "./useOptimisticPrefs";

/** Launch behaviour. Both switches share the same persisted pair. */
export function GeneralStartupSection() {
  const { t } = useLocale();

  return (
    <Group title={t("settings.general.startup.title")}>
      <AutostartRows />
    </Group>
  );
}

function AutostartRows() {
  const { t } = useLocale();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void loadAutostart()
      .then((status) => {
        if (!alive) return;
        setEnabled(status.enabled);
        setMinimized(status.minimized);
      })
      .catch(() => {
        if (alive) setEnabled(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const persist = (nextEnabled: boolean, nextMinimized: boolean) => {
    const previous = { enabled, minimized };
    setError(null);
    setEnabled(nextEnabled);
    setMinimized(nextMinimized);
    void saveAutostart(nextEnabled, nextMinimized).catch(() => {
      setEnabled(previous.enabled);
      setMinimized(previous.minimized);
      setError(t("settings.general.autostart.error"));
    });
  };

  return (
    <>
      <Row
        id="autostart"
        label={t("settings.general.autostart.label")}
        description={error ?? t("settings.general.autostart.description")}
      >
        <Toggle
          label={t("settings.general.autostart.label")}
          on={enabled ?? false}
          onChange={(next) => persist(next, minimized)}
          disabled={enabled === null}
        />
      </Row>
      <Row
        id="autostart-minimized"
        label={t("settings.general.autostart.minimized.label")}
        description={
          enabled
            ? t("settings.general.autostart.minimized.description")
            : t("settings.general.autostart.minimized.requires")
        }
      >
        <Toggle
          label={t("settings.general.autostart.minimized.label")}
          on={minimized}
          onChange={(next) => persist(enabled ?? false, next)}
          disabled={!enabled}
        />
      </Row>
    </>
  );
}

/**
 * logind sleep inhibitor while a turn runs. Runtime only: no restart, because
 * the Rust side takes and releases the lock as turns come and go.
 */
export function GeneralPowerSection() {
  const { t } = useLocale();
  const {
    value: prefs,
    loaded,
    error: saveError,
    update,
  } = useOptimisticPrefs<PowerPrefs>({
    load: async () => {
      const loaded = await loadPowerPrefs();
      // An older or partial document shape is worse than the declared default.
      return typeof loaded?.preventSleepDuringTurns === "boolean"
        ? loaded
        : POWER_DEFAULT;
    },
    save: (next, previous) => savePowerPrefs(next, previous),
    fallback: POWER_DEFAULT,
  });

  const setPreventSleepDuringTurns = (preventSleepDuringTurns: boolean) =>
    update(() => ({ preventSleepDuringTurns }));

  return (
    <Group
      title={t("settings.general.power.title")}
      description={t("settings.general.power.description")}
    >
      {saveError ? (
        <p
          role="alert"
          className="mx-4 mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-300"
        >
          {t("settings.common.save_failed", { detail: saveError })}
        </p>
      ) : null}
      <Row
        id="prevent-sleep"
        label={t("settings.general.prevent_sleep.label")}
        description={t("settings.general.prevent_sleep.description")}
      >
        <Toggle
          label={t("settings.general.prevent_sleep.label")}
          on={prefs.preventSleepDuringTurns}
          onChange={setPreventSleepDuringTurns}
          disabled={!loaded}
        />
      </Row>
    </Group>
  );
}
