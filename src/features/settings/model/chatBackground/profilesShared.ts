import type { ChatBackgroundConfig } from "./config";

export const PROFILES_KEY = "kernelcode.chatBackgroundProfiles";
export const PROFILES_VERSION = 1;
export const PROFILE_NAME_MAX_CHARS = 80;
export const PROFILE_MAX_COUNT = 32;
export const PROFILE_MAX_IMAGES = 8;
export const PROFILE_MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const PROFILE_MAX_JSON_BYTES = 64 * 1024 * 1024;

export type BackgroundProfile = {
  id: string;
  name: string;
  config: ChatBackgroundConfig;
  createdAt: number;
};

export type ProfileScheduleMode = "off" | "theme" | "clock";

/**
 * `theme` uses the light/dark pair; `clock` uses the day/night pair. Keeping
 * both pairs means switching modes does not lose the other schedule.
 */
export type BackgroundProfileSchedule = {
  mode: ProfileScheduleMode;
  lightId?: string;
  darkId?: string;
  dayId?: string;
  nightId?: string;
  dayStart: string;
  dayEnd: string;
};

export type BackgroundProfileStore = {
  profiles: BackgroundProfile[];
  schedule: BackgroundProfileSchedule;
};

export const PROFILE_SCHEDULE_DEFAULT: BackgroundProfileSchedule = {
  mode: "off",
  dayStart: "07:00",
  dayEnd: "19:00",
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function profileName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (!name || Array.from(name).length > PROFILE_NAME_MAX_CHARS) return null;
  return name;
}

export function newId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function cloneConfig(
  config: ChatBackgroundConfig,
): ChatBackgroundConfig {
  return JSON.parse(JSON.stringify(config)) as ChatBackgroundConfig;
}

export function emptyStore(): BackgroundProfileStore {
  return { profiles: [], schedule: { ...PROFILE_SCHEDULE_DEFAULT } };
}
