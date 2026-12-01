import {
  isRecord,
  PROFILE_SCHEDULE_DEFAULT,
  type BackgroundProfile,
  type BackgroundProfileSchedule,
} from "./profilesShared";

const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function normalizeTime(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const match = CLOCK_TIME.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : fallback;
}

export function normalizeSchedule(
  value: unknown,
  ids: ReadonlySet<string>,
): BackgroundProfileSchedule {
  if (!isRecord(value)) return { ...PROFILE_SCHEDULE_DEFAULT };
  const mode =
    value.mode === "theme" || value.mode === "clock" ? value.mode : "off";
  const id = (key: string) => {
    const candidate = value[key];
    return typeof candidate === "string" && ids.has(candidate)
      ? candidate
      : undefined;
  };
  return {
    mode,
    ...(id("lightId") ? { lightId: id("lightId") } : {}),
    ...(id("darkId") ? { darkId: id("darkId") } : {}),
    ...(id("dayId") ? { dayId: id("dayId") } : {}),
    ...(id("nightId") ? { nightId: id("nightId") } : {}),
    dayStart: normalizeTime(value.dayStart, PROFILE_SCHEDULE_DEFAULT.dayStart),
    dayEnd: normalizeTime(value.dayEnd, PROFILE_SCHEDULE_DEFAULT.dayEnd),
  };
}

/** "07:30" becomes 450; anything else becomes null. */
export function parseClockTime(value: string): number | null {
  const match = CLOCK_TIME.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** A window that ends before it starts wraps through midnight. */
export function isDayTime(
  minutes: number,
  start: string,
  end: string,
): boolean {
  const from = parseClockTime(start);
  const to = parseClockTime(end);
  if (from === null || to === null || from === to) return true;
  return from < to
    ? minutes >= from && minutes < to
    : minutes >= from || minutes < to;
}

export function scheduledProfileId(
  schedule: BackgroundProfileSchedule,
  profiles: readonly BackgroundProfile[],
  context: { dark: boolean; minutes: number },
): string | null {
  const ids = new Set(profiles.map((profile) => profile.id));
  if (schedule.mode === "theme") {
    const id = context.dark ? schedule.darkId : schedule.lightId;
    return id && ids.has(id) ? id : null;
  }
  if (schedule.mode === "clock") {
    const day = isDayTime(context.minutes, schedule.dayStart, schedule.dayEnd);
    const id = day ? schedule.dayId : schedule.nightId;
    return id && ids.has(id) ? id : null;
  }
  return null;
}
