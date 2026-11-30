import { t as enT, type Translate } from "../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

const DAY_MS = 24 * 60 * 60 * 1000;

/** Which of the inset sidebar's date groups a session's last activity is in. */
export function sessionAgeLabel(
  updatedAt: number,
  now: number,
  tr: Translate = enTranslate,
): string {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const startOfToday = today.getTime();
  if (updatedAt >= startOfToday) return tr("transcript.today");
  if (updatedAt >= startOfToday - DAY_MS) return tr("transcript.yesterday");
  if (updatedAt >= startOfToday - 6 * DAY_MS)
    return tr("shell.filters.last_7_days");
  return tr("shell.sidebar.older");
}
