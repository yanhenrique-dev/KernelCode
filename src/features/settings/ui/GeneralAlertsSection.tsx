import { useEffect, useState, useSyncExternalStore } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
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
  loadSoundsEnabled,
  loadSoundsVolume,
  playCue,
  saveSoundsEnabled,
  saveSoundsVolume,
  subscribeSoundsEnabled,
} from "../model/sounds";
import { Group, Row, Slider, Toggle } from "./controls";
import { errorMessage } from "./formatError";

/**
 * The two alert channels. Sounds owns its volume and preview; notifications
 * owns the OS permission state, the test banner and the blocked/unavailable
 * explanations that sit next to their switches.
 */
export function GeneralAlertsSection() {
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

  return (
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
