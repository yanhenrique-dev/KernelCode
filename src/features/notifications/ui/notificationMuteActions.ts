import {
  isProjectMuted,
  NOTIFICATION_MUTE_HOURS,
  type ProjectNotificationPreference,
} from "../model/notificationPreferences";
import {
  getIntlLocale,
  t as enT,
  type Translate,
} from "../../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

/** A single status label for the project rail, menus, and mute controls. */
export function notificationMuteStatus(
  preference: ProjectNotificationPreference | undefined,
  tr: Translate = enTranslate,
): string | null {
  if (!preference || !isProjectMuted(preference)) return null;
  const mutedUntil = preference.mutedUntil;
  if (mutedUntil === null) return tr("notifications.muted_until_resumed");
  // isProjectMuted only holds for null or a future timestamp; guard the field
  // instead of asserting non-null so the type is narrowed without `!`.
  if (typeof mutedUntil !== "number") return null;
  return tr("notifications.muted_until", {
    date: new Date(mutedUntil).toLocaleString(getIntlLocale(), {
      dateStyle: "medium",
      timeStyle: "short",
    }),
  });
}

type MutePreset = {
  kind: "item";
  id: string;
  label: string;
  milliseconds?: number | null;
};

/** The same preset IDs and durations are used by project and Inbox menus. */
function mutePresets(tr: Translate): MutePreset[] {
  return [
    ...NOTIFICATION_MUTE_HOURS.map(
      (hours): MutePreset => ({
        kind: "item",
        id: `mute:${hours}`,
        label:
          hours === 1
            ? tr("notifications.hours_one", { count: hours })
            : tr("notifications.hours_other", { count: hours }),
        milliseconds: hours * 3_600_000,
      }),
    ),
    {
      kind: "item",
      id: "mute:indefinite",
      label: tr("notifications.until_resumed"),
      milliseconds: null,
    },
    {
      kind: "item",
      id: "mute:custom",
      label: tr("notifications.choose_date"),
    },
  ];
}

export function notificationMuteActions(
  now = new Date(Date.now()),
  tr: Translate = enTranslate,
): MutePreset[] {
  return mutePresets(tr).map((action) => {
    if (action.milliseconds == null) return action;
    const until = new Date(now.getTime() + action.milliseconds);
    // Format the clock with the app locale: 24h vs 12h and the separator are
    // locale decisions, not something to derive from `getHours()`.
    const time = new Intl.DateTimeFormat(getIntlLocale(), {
      hour: "numeric",
      minute: "2-digit",
    }).format(until);
    const day =
      until.toDateString() === now.toDateString()
        ? ""
        : tr("notifications.tomorrow_prefix");
    return { ...action, label: `${action.label} (${day}${time})` };
  });
}

export function notificationMuteDeadline(
  id: string,
): number | null | undefined {
  const action = mutePresets(enTranslate).find((item) => item.id === id);
  if (!action || action.milliseconds === undefined) return undefined;
  return action.milliseconds === null ? null : Date.now() + action.milliseconds;
}
