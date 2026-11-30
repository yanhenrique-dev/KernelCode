import {
  loadLocalePreference,
  saveLocalePreference,
  subscribeLocale,
  useLocale,
} from "../../../shared/lib/locale";
import { ArrowDownCircle, Globe, Loader, RefreshCw } from "../../../shared/ui/icons";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { loadAutostart, saveAutostart } from "../data/autostart";
import { openUpdateDialog } from "../model/updateDialog";
import {
  loadPowerPrefs,
  POWER_DEFAULT,
  savePowerPrefs,
  type PowerPrefs,
} from "../data/power";
import {
  loadVisualEffectsPreference,
  saveVisualEffectsPreference,
  subscribeVisualEffects,
} from "../data/visualEffects";
import {
  loadAgentNotesEnabled,
  loadLiveAgentsEnabled,
  loadNotesEnabled,
  saveAgentNotesEnabled,
  saveLiveAgentsEnabled,
  saveNotesEnabled,
  subscribeAgentNotesEnabled,
  subscribeLiveAgentsEnabled,
  subscribeNotesEnabled,
} from "../model/settings";
import {
  loadSoundsEnabled,
  loadSoundsVolume,
  playCue,
  saveSoundsEnabled,
  saveSoundsVolume,
  subscribeSoundsEnabled,
} from "../model/sounds";
import { useOptimisticPrefs } from "./useOptimisticPrefs";
import { DiscordPresenceSettings } from "./DiscordPresenceSettings";
import { PerformanceSection } from "./PerformanceSection";
import {
  cachedNotificationPermission,
  loadNotificationsEnabled,
  probeNotificationPermission,
  requestNotificationPermission,
  saveNotificationsEnabled,
  sendTestNotification,
  subscribeNotificationsEnabled,
  type NotificationPermission,
} from "../../notifications/data/notifications";
import {
  installPendingUpdate,
  packageManagedInstall,
  packageManagerHint,
  readAppVersion,
  runUpdateFlow,
  type UpdaterSnapshot,
} from "../data/updater";
import {
  Group,
  Row,
  Segmented,
  Select,
  Slider,
  Toggle,
} from "./controls";
import { errorMessage } from "./formatError";
import { looksLikeProject } from "../../projects/model/recents";
import {
  disableNotesAccess,
  enableNotesAccess,
} from "../../notes/data/notesAccess";

export function GeneralPage({
  onOpenWhatsNew,
  notesSessionId,
  notesCwd,
}: {
  onOpenWhatsNew: (version: string) => void;
  /** Session whose notes-only grant the toggle grants or revokes. */
  notesSessionId?: string;
  notesCwd?: string;
}) {
  const { t } = useLocale();
  const soundsEnabled = useSyncExternalStore(
    subscribeSoundsEnabled,
    loadSoundsEnabled,
  );
  const soundsVolume = useSyncExternalStore(
    subscribeSoundsEnabled,
    loadSoundsVolume,
  );
  const notificationsEnabled = useSyncExternalStore(
    subscribeNotificationsEnabled,
    loadNotificationsEnabled,
  );
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermission>(cachedNotificationPermission);
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
  );
  const agentNotesEnabled = useSyncExternalStore(
    subscribeAgentNotesEnabled,
    loadAgentNotesEnabled,
  );
  const liveAgentsEnabled = useSyncExternalStore(
    subscribeLiveAgentsEnabled,
    loadLiveAgentsEnabled,
  );
  const localePreference = useSyncExternalStore(
    subscribeLocale,
    loadLocalePreference,
  );
  const [testError, setTestError] = useState<string | null>(null);

  // The user may flip the switch in System Settings and come back: re-read
  // the OS state whenever the window regains focus while the toggle is on.
  useEffect(() => {
    if (!notificationsEnabled) return;
    let alive = true;
    const refresh = () => {
      void probeNotificationPermission().then((next) => {
        if (alive) setNotificationPermission(next);
      });
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      window.removeEventListener("focus", refresh);
    };
  }, [notificationsEnabled]);

  const onSoundsEnabled = (next: boolean) => {
    saveSoundsEnabled(next);
  };

  const runTestNotification = () => {
    setTestError(null);
    void sendTestNotification(
      "KernelCode",
      t("settings.general.notifications.test_subtitle"),
      t("settings.general.notifications.test_body"),
    ).catch((err) => {
      setTestError(errorMessage(err));
    });
  };

  const onNotificationsEnabled = (next: boolean) => {
    saveNotificationsEnabled(next);
    setTestError(null);
    if (!next) return;
    void requestNotificationPermission().then((nextPermission) => {
      setNotificationPermission(nextPermission);
      // Enabling is the user gesture: confirm it with one real banner.
      if (nextPermission === "granted") runTestNotification();
    });
  };

  const onNotesEnabled = (next: boolean) => {
    saveNotesEnabled(next);
  };

  const onAgentNotesEnabled = (next: boolean) => {
    saveAgentNotesEnabled(next);
    // Rust checks window.label and revokes by session, so only the active
    // session of this window is affected. Without a project the flag is saved
    // and the grant is attempted on the next submit, when cwd is known.
    if (!notesSessionId) return;
    if (next) {
      if (!notesCwd || !looksLikeProject(notesCwd)) return;
      void enableNotesAccess(notesSessionId, notesCwd).catch(() => undefined);
    } else {
      void disableNotesAccess(notesSessionId).catch(() => undefined);
    }
  };

  const onLiveAgentsEnabled = (next: boolean) => {
    saveLiveAgentsEnabled(next);
  };

  return (
    <>
      <Group
        title={t("settings.general.alerts.title")}
        description={t("settings.general.alerts.description")}
      >
        <Row
          id="sounds"
          label={t("settings.general.sounds.label")}
          description={t("settings.general.sounds.description")}
        >
          <div className="flex items-center gap-2">
            <SecondaryButton
              onClick={() =>
                playCue(
                  "turnFinished",
                  {
                    projectId: "sound-preview",
                    category: "agentFinished",
                    occurredAt: Date.now(),
                  },
                  // Preview always sounds while Sounds is on: Notifications,
                  // window/project policy and cue bursts must not mute it.
                  { preview: true },
                )
              }
              disabled={!soundsEnabled}
              title={t("settings.general.sounds.preview_disabled")}
            >
              {t("settings.general.sounds.preview")}
            </SecondaryButton>
            <Toggle
              label={t("settings.general.sounds.toggle")}
              on={soundsEnabled}
              onChange={onSoundsEnabled}
            />
          </div>
        </Row>
        <Row
          id="sounds-volume"
          label={t("settings.general.sounds.volume")}
          description={t("settings.general.sounds.volume_desc")}
        >
          <Slider
            label={t("settings.general.sounds.volume")}
            value={soundsVolume}
            display={`${soundsVolume}%`}
            min={0}
            max={100}
            onChange={saveSoundsVolume}
          />
        </Row>
        <Row
          id="notifications"
          label={t("settings.section.notifications.label")}
          description={t("settings.general.notifications.description")}
        >
          {notificationsEnabled && notificationPermission === "denied" ? (
            <NotificationsBlocked />
          ) : null}
          {notificationsEnabled && notificationPermission === "unsupported" ? (
            <span className="text-[12px] text-content/45">
              {t("settings.general.notifications.unavailable")}
            </span>
          ) : null}
          {testError ? (
            <span role="alert" className="text-[11px] text-red-300">
              {t("settings.general.notifications.test_failed", {
                error: testError,
              })}
            </span>
          ) : null}
          <Toggle
            label={t("settings.general.notifications.toggle")}
            on={notificationsEnabled}
            onChange={onNotificationsEnabled}
          />
        </Row>
      </Group>

      <Group
        title={t("settings.general.workspace.title")}
        description={t("settings.general.workspace.description")}
      >
        <Row
          id="language"
          label={t("settings.general.language.label")}
          description={t("settings.general.language.description")}
        >
          <Select
            label={t("settings.general.language.label")}
            value={localePreference}
            options={[
              {
                value: "system",
                label: t("settings.general.language.option.system"),
                icon: <Globe aria-hidden className="size-3.5" />,
              },
              {
                value: "en",
                label: t("settings.general.language.option.english"),
              },
              {
                value: "pt-BR",
                label: t("settings.general.language.option.portuguese"),
              },
            ]}
            onChange={(value) =>
              saveLocalePreference(
                value === "system" || value === "en" || value === "pt-BR"
                  ? value
                  : "system",
              )
            }
          />
        </Row>
        <Row
          id="notes"
          label={t("settings.general.notes.label")}
          description={t("settings.general.notes.description")}
        >
          <Toggle
            label={t("settings.general.notes.toggle")}
            on={notesEnabled}
            onChange={onNotesEnabled}
          />
        </Row>
        <Row
          id="agent-notes"
          label={t("settings.general.agent_notes.label")}
          description={t("settings.general.agent_notes.description")}
        >
          <Toggle
            label={t("settings.general.agent_notes.toggle")}
            on={agentNotesEnabled}
            onChange={onAgentNotesEnabled}
          />
        </Row>
        <Row
          id="working-agents"
          label={t("settings.general.working_agents.label")}
          description={t("settings.general.working_agents.description")}
        >
          <Toggle
            label={t("settings.general.working_agents.toggle")}
            on={liveAgentsEnabled}
            onChange={onLiveAgentsEnabled}
          />
        </Row>
        <VisualEffectsRow />
      </Group>

      <Group title={t("settings.general.startup.title")}>
        <AutostartRow />
      </Group>

      <PerformanceSection />
      <PowerSection />
      <DiscordPresenceSettings />

      <Group title={t("settings.general.about.title")}>
        <UpdateRow onOpenWhatsNew={onOpenWhatsNew} />
      </Group>
    </>
  );
}
function AutostartRow() {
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

function VisualEffectsRow() {
  const { t } = useLocale();
  const visualEffects = useSyncExternalStore(
    subscribeVisualEffects,
    loadVisualEffectsPreference,
  );

  return (
    <Row
      id="visual-effects"
      label={t("settings.general.visual_effects.label")}
      description={
        <>
          {t("settings.general.visual_effects.description")}
          <span className="mt-1 block text-xs text-content/60">
            {t("settings.general.visual_effects.hint_auto")}
          </span>
        </>
      }
    >
      <Segmented
        label={t("settings.general.visual_effects.label")}
        value={visualEffects}
        options={[
          {
            value: "auto",
            label: t("settings.general.visual_effects.option.auto"),
          },
          {
            value: "full",
            label: t("settings.general.visual_effects.option.full"),
          },
          {
            value: "reduced",
            label: t("settings.general.visual_effects.option.reduced"),
          },
        ]}
        onChange={(next) => saveVisualEffectsPreference(next)}
      />
    </Row>
  );
}

/**
 * logind sleep inhibitor while a turn runs. Runtime only: no restart, because
 * the Rust side takes and releases the lock as turns come and go.
 */
function PowerSection() {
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
function UpdateRow({
  onOpenWhatsNew,
}: {
  onOpenWhatsNew: (version: string) => void;
}) {
  const { t } = useLocale();
  const mountedRef = useRef(true);
  const [snapshot, setSnapshot] = useState<UpdaterSnapshot>({
    phase: "idle",
    currentVersion: "…",
  });

  useEffect(() => {
    // StrictMode replays this setup after its cleanup; without resetting here
    // the updater's progress reports would be dropped in development.
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Progress from the updater flow may land after the page unmounted; drop it
  // silently instead of setting state on a dead component.
  const report = (next: UpdaterSnapshot) => {
    if (mountedRef.current) setSnapshot(next);
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.all([readAppVersion(), packageManagedInstall()])
      .then(([currentVersion, packageManaged]) => {
        if (cancelled) return;
        setSnapshot((current) => ({
          ...current,
          currentVersion,
          packageManaged: packageManaged ?? undefined,
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const busy =
    snapshot.phase === "checking" || snapshot.phase === "downloading";
  const hasUpdate = snapshot.phase === "available";

  const onClick = async () => {
    if (busy) return;
    if (hasUpdate) {
      await installPendingUpdate(report);
      return;
    }
    openUpdateDialog(await runUpdateFlow(true, report));
  };

  const status =
    snapshot.phase === "available"
      ? t("settings.general.update.available", {
          availableVersion: snapshot.availableVersion ?? "",
        })
      : snapshot.phase === "downloading"
        ? snapshot.progress != null
          ? t("settings.general.update.downloading", {
              progress: snapshot.progress,
            })
          : t("settings.general.update.downloading_pending")
        : snapshot.phase === "checking"
          ? t("settings.general.update.checking")
          : snapshot.phase === "current"
            ? t("settings.general.update.current")
            : snapshot.phase === "error"
              ? (snapshot.error ?? t("settings.general.update.failed"))
              : snapshot.reason === "not_configured"
                ? t("updater.dialog.not_configured")
                : snapshot.reason === "not_available"
                  ? t("updater.dialog.not_available")
                  : snapshot.packageManaged
                    ? packageManagerHint(snapshot.packageManaged, t)
                    : t("settings.general.update.idle");

  return (
    <Row
      id="update"
      label={
        <span className="flex items-baseline gap-2">
          {t("settings.general.update.label")}
          <span className="font-mono text-[12px] text-content/45">
            {snapshot.currentVersion}
          </span>
        </span>
      }
      description={status}
    >
      <div className="flex items-center gap-2">
        <SecondaryButton
          onClick={() => onOpenWhatsNew(snapshot.currentVersion)}
          disabled={snapshot.currentVersion === "…"}
        >
          {t("settings.general.update.whats_new")}
        </SecondaryButton>
        <SecondaryButton onClick={() => void onClick()} disabled={busy}>
          {busy ? (
            <Loader className="size-3.5 animate-spin" aria-hidden />
          ) : hasUpdate ? (
            <ArrowDownCircle className="size-3.5 text-accent" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" strokeWidth={1.75} aria-hidden />
          )}
          {hasUpdate
            ? t("settings.general.update.download")
            : t("settings.general.update.check")}
        </SecondaryButton>
      </div>
    </Row>
  );
}
function NotificationsBlocked() {
  const { t } = useLocale();
  return (
    <span className="flex items-center gap-2 text-[12px] text-content/45">
      {t("settings.general.notifications.permission_needed")}
    </span>
  );
}
