import type { ExplorerMenuItem } from "../../files/ui/ExplorerMenu";
import { reminderTime } from "../model/sessionReminders";
import { type Translate, t } from "../../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => t("en", key, vars);

export function sessionReminderPresets(
  now = new Date(),
  tr: Translate = enTranslate,
) {
  const timeInHours = (hours: 1 | 3) => {
    const date = new Date(reminderTime(`reminder:${hours}h`, now)!);
    return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  };

  return [
    {
      kind: "item",
      id: "reminder:1h",
      label: tr("reminders.in_1_hour", { time: timeInHours(1) }),
    },
    {
      kind: "item",
      id: "reminder:3h",
      label: tr("reminders.in_3_hours", { time: timeInHours(3) }),
    },
    {
      kind: "item",
      id: "reminder:evening",
      label: tr("reminders.evening"),
      disabled: reminderTime("reminder:evening", now) == null,
    },
    { kind: "item", id: "reminder:tomorrow", label: tr("reminders.tomorrow") },
    {
      kind: "item",
      id: "reminder:next-week",
      label: tr("reminders.next_week"),
    },
  ] satisfies ExplorerMenuItem[];
}
