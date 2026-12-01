import {
  getIntlLocale,
  t as enT,
  type Translate,
} from "../../../shared/lib/locale";
import {
  AUTOMATION_WEEKDAY_KEYS,
  type Automation,
  type AutomationRun,
} from "./automationsTypes";
import {
  clampClockValue,
  parseClockTime,
} from "./automationsScheduling";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export function formatAutomationRunAt(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return "—";
  return new Date(at).toLocaleString(getIntlLocale(), {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatAutomationRunDuration(
  run: Pick<
    AutomationRun,
    "status" | "createdAt" | "startedAt" | "completedAt"
  >,
  now = Date.now(),
): string {
  const live = run.status === "pending" || run.status === "running";
  const start =
    run.startedAt ?? (run.status === "pending" ? undefined : run.createdAt);
  const end = run.completedAt ?? (live && start ? now : undefined);
  if (!start || end == null || end < start) return "—";
  const minutes = Math.floor((end - start) / 60_000);
  if (minutes < 1) return "< 1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function gmtOffsetLabel(date = new Date()): string {
  const minutes = -date.getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  const absolute = Math.abs(minutes);
  const hours = Math.floor(absolute / 60);
  const rest = absolute % 60;
  return rest === 0
    ? `GMT${sign}${hours}`
    : `GMT${sign}${hours}:${String(rest).padStart(2, "0")}`;
}

export function nextRunPreview(
  at: number,
  tr: Translate = enTranslate,
  locale: string = getIntlLocale(),
): string {
  const date = new Date(at);
  const day = date
    .toLocaleDateString(locale, {
      weekday: "short",
      day: "numeric",
      month: "short",
    })
    .replace(/,/g, "");
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const zone =
    new Intl.DateTimeFormat(locale, { timeZoneName: "short" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ??
    gmtOffsetLabel(date);
  return `${tr("automations.next_run")} ${day}, ${time} ${zone}`;
}

export function automationScheduleLabel(
  automation: Pick<
    Automation,
    "scheduleKind" | "minute" | "time" | "dayOfWeek"
  >,
  tr: Translate = enTranslate,
): string {
  const time = formatClock(automation.time);
  if (automation.scheduleKind === "hourly") {
    return tr("automations.schedule_hourly", {
      minute: String(clampClockValue(automation.minute, 0, 59)).padStart(2, "0"),
    });
  }
  if (automation.scheduleKind === "daily") {
    return tr("automations.schedule_daily", { time });
  }
  if (automation.scheduleKind === "weekdays") {
    return tr("automations.schedule_weekdays", { time });
  }
  const weekdayKey = AUTOMATION_WEEKDAY_KEYS[automation.dayOfWeek];
  if (weekdayKey) {
    return `${tr(weekdayKey)} ${tr("automations.at_word")} ${time}`;
  }
  return tr("automations.schedule_weekly", { time });
}

function formatClock(value: string): string {
  const [hour, minute] = parseClockTime(value);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(
    getIntlLocale(),
    {
      hour: "numeric",
      minute: "2-digit",
    },
  );
}
