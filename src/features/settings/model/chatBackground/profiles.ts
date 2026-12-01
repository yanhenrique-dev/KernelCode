import { invoke } from "../../../../platform/tauri/invoke";
import { readBinaryFile } from "../../../../platform/tauri/fs";
import { readJson, writeJsonStrict } from "../storage";
import {
  normalizeChatBackgroundConfig,
  type ChatBackgroundConfig,
} from "./config";
import { loadGlobalChatBackground } from "./legacy";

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

type BackgroundProfileStore = {
  profiles: BackgroundProfile[];
  schedule: BackgroundProfileSchedule;
};

type ProfileImageExport = { ext: string; data: string };

type BackgroundProfileExport = {
  v: 1;
  name: string;
  config: ChatBackgroundConfig;
  images: Record<string, ProfileImageExport>;
};

export const PROFILE_SCHEDULE_DEFAULT: BackgroundProfileSchedule = {
  mode: "off",
  dayStart: "07:00",
  dayEnd: "19:00",
};

const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "avif",
  "bmp",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function profileName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (!name || Array.from(name).length > PROFILE_NAME_MAX_CHARS) return null;
  return name;
}

function newId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function cloneConfig(config: ChatBackgroundConfig): ChatBackgroundConfig {
  return JSON.parse(JSON.stringify(config)) as ChatBackgroundConfig;
}

function emptyStore(): BackgroundProfileStore {
  return { profiles: [], schedule: { ...PROFILE_SCHEDULE_DEFAULT } };
}

function storedVersion(): number | null {
  const raw = readJson<unknown>(PROFILES_KEY, null);
  return isRecord(raw) && typeof raw.v === "number" ? raw.v : null;
}

const CLOCK_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function normalizeTime(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const match = CLOCK_TIME.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : fallback;
}

function normalizeSchedule(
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

function normalizeProfile(value: unknown): BackgroundProfile | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === "string" && value.id.trim() ? value.id : null;
  const name = profileName(value.name);
  const config = normalizeChatBackgroundConfig(value.config);
  if (!id || !name || !config) return null;
  return {
    id,
    name,
    config,
    createdAt:
      typeof value.createdAt === "number" && Number.isFinite(value.createdAt)
        ? value.createdAt
        : 0,
  };
}

export function loadProfileStore(): BackgroundProfileStore {
  if (storedVersion() !== PROFILES_VERSION) return emptyStore();
  const raw = readJson<unknown>(PROFILES_KEY, null);
  if (!isRecord(raw)) return emptyStore();
  const profiles: BackgroundProfile[] = [];
  const ids = new Set<string>();
  for (const entry of Array.isArray(raw.profiles) ? raw.profiles : []) {
    const profile = normalizeProfile(entry);
    if (!profile || ids.has(profile.id)) continue;
    ids.add(profile.id);
    profiles.push(profile);
    if (profiles.length >= PROFILE_MAX_COUNT) break;
  }
  return {
    profiles,
    schedule: normalizeSchedule(raw.schedule, ids),
  };
}

/**
 * Returns false when a newer version owns the key, so it is not downgraded,
 * or when the write failed.
 */
export function saveProfileStore(store: BackgroundProfileStore): boolean {
  const version = storedVersion();
  if (version !== null && version > PROFILES_VERSION) return false;
  try {
    writeJsonStrict(PROFILES_KEY, {
      v: PROFILES_VERSION,
      profiles: store.profiles,
      schedule: store.schedule,
    });
  } catch {
    return false;
  }
  return true;
}

export function addProfile(
  name: string,
  config: ChatBackgroundConfig,
): BackgroundProfile | null {
  const clean = profileName(name);
  const normalized = normalizeChatBackgroundConfig(config);
  if (!clean || !normalized) return null;
  const store = loadProfileStore();
  if (store.profiles.length >= PROFILE_MAX_COUNT) return null;
  const profile: BackgroundProfile = {
    id: newId(),
    name: clean,
    config: cloneConfig(normalized),
    createdAt: Date.now(),
  };
  if (
    !saveProfileStore({
      ...store,
      profiles: [profile, ...store.profiles],
    })
  ) {
    return null;
  }
  return profile;
}

/** Copies the current image into the content-addressed store first, so a
 * profile keeps its own file when the current background is replaced. */
export async function saveCurrentAsProfile(
  name: string,
): Promise<BackgroundProfile | null> {
  const config = cloneConfig(loadGlobalChatBackground().config);
  if (config.source?.kind === "image") {
    if (!imageExtension(config.source.path)) return null;
    const bytes = await readBinaryFile(config.source.path);
    if (bytes.length === 0 || bytes.length > PROFILE_MAX_IMAGE_BYTES) {
      return null;
    }
    const path = await invoke<string>("save_profile_background_bytes", bytes);
    config.source = { kind: "image", path };
  }
  return addProfile(name, config);
}

export function renameProfile(id: string, name: string): boolean {
  const clean = profileName(name);
  if (!clean) return false;
  const store = loadProfileStore();
  const profiles = store.profiles.map((profile) =>
    profile.id === id ? { ...profile, name: clean } : profile,
  );
  if (!profiles.some((profile) => profile.id === id)) return false;
  return saveProfileStore({ ...store, profiles });
}

export function duplicateProfile(
  id: string,
  name: string,
): BackgroundProfile | null {
  const clean = profileName(name);
  const store = loadProfileStore();
  const source = store.profiles.find((profile) => profile.id === id);
  if (!clean || !source || store.profiles.length >= PROFILE_MAX_COUNT) {
    return null;
  }
  const copy: BackgroundProfile = {
    ...source,
    id: newId(),
    name: clean,
    config: cloneConfig(source.config),
    createdAt: Date.now(),
  };
  if (
    !saveProfileStore({
      ...store,
      profiles: [copy, ...store.profiles],
    })
  ) {
    return null;
  }
  return copy;
}

export function deleteProfile(id: string): boolean {
  const store = loadProfileStore();
  if (!store.profiles.some((profile) => profile.id === id)) return false;
  const schedule = normalizeSchedule(
    {
      ...store.schedule,
      lightId: store.schedule.lightId === id ? undefined : store.schedule.lightId,
      darkId: store.schedule.darkId === id ? undefined : store.schedule.darkId,
      dayId: store.schedule.dayId === id ? undefined : store.schedule.dayId,
      nightId: store.schedule.nightId === id ? undefined : store.schedule.nightId,
    },
    new Set(
      store.profiles.filter((profile) => profile.id !== id).map((p) => p.id),
    ),
  );
  return saveProfileStore({
    profiles: store.profiles.filter((profile) => profile.id !== id),
    schedule,
  });
}

export function saveProfileSchedule(
  schedule: BackgroundProfileSchedule,
): BackgroundProfileSchedule | null {
  const store = loadProfileStore();
  const next = normalizeSchedule(
    schedule,
    new Set(store.profiles.map((profile) => profile.id)),
  );
  return saveProfileStore({ ...store, schedule: next }) ? next : null;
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

export function profileBackgroundImagePaths(): string[] {
  return loadProfileStore().profiles.flatMap((profile) =>
    profile.config.source?.kind === "image" ? [profile.config.source.path] : [],
  );
}

const PATH_SEPARATOR = /[\\/]/;
const HASH_REFERENCE = /^hash:([0-9a-f]{64})$/;
const HASH_KEY = /^[0-9a-f]{64}$/;

function imageExtension(path: string): string | null {
  const name = path.split(PATH_SEPARATOR).pop() ?? "";
  const dot = name.lastIndexOf(".");
  const extension = dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
  return IMAGE_EXTENSIONS.has(extension) ? extension : null;
}

function hashReference(path: string): string | null {
  const match = HASH_REFERENCE.exec(path);
  return match ? match[1] : null;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function base64FromBytes(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function bytesFromBase64(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
}

/** Builds the portable JSON; the current image becomes a hash reference. */
export async function buildProfileExport(
  profile: BackgroundProfile,
): Promise<string> {
  const config = cloneConfig(profile.config);
  const images: Record<string, ProfileImageExport> = {};
  if (config.source?.kind === "image") {
    const extension = imageExtension(config.source.path);
    if (!extension) throw new Error("Profile image format is not supported.");
    const bytes = await readBinaryFile(config.source.path);
    if (bytes.length > PROFILE_MAX_IMAGE_BYTES) {
      throw new Error("Profile image is too large to export.");
    }
    const hash = await sha256Hex(bytes);
    images[hash] = { ext: extension, data: base64FromBytes(bytes) };
    config.source = { kind: "image", path: `hash:${hash}` };
  }
  const payload: BackgroundProfileExport = {
    v: 1,
    name: profile.name,
    config,
    images,
  };
  return JSON.stringify(payload, null, 2);
}

function normalizeImages(value: unknown): Record<string, ProfileImageExport> {
  if (value === undefined) return {};
  if (!isRecord(value)) throw new Error("Profile images must be an object.");
  const entries = Object.entries(value);
  if (entries.length > PROFILE_MAX_IMAGES) {
    throw new Error("Profile has too many images.");
  }
  const images: Record<string, ProfileImageExport> = {};
  let total = 0;
  for (const [hash, entry] of entries) {
    if (!HASH_KEY.test(hash)) {
      throw new Error("Profile image keys must be content hashes.");
    }
    if (!isRecord(entry)) throw new Error("Profile image entry is invalid.");
    const ext = typeof entry.ext === "string" ? entry.ext.toLowerCase() : "";
    if (!IMAGE_EXTENSIONS.has(ext)) {
      throw new Error("Profile image format is not supported.");
    }
    const data = typeof entry.data === "string" ? entry.data : "";
    if (!data) throw new Error("Profile image data is missing.");
    if (data.length > Math.ceil(PROFILE_MAX_IMAGE_BYTES / 3) * 4) {
      throw new Error("Profile image is too large.");
    }
    total += data.length;
    if (total > PROFILE_MAX_JSON_BYTES) {
      throw new Error("Profile images are too large.");
    }
    images[hash] = { ext, data };
  }
  return images;
}

type ParsedProfileExport = {
  name: string;
  config: ChatBackgroundConfig;
  images: Record<string, ProfileImageExport>;
};

/** Validates the envelope and the image references before anything is written. */
export function parseProfileExport(text: string): ParsedProfileExport {
  if (text.length > PROFILE_MAX_JSON_BYTES) {
    throw new Error("Profile file is too large.");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Profile is not valid JSON.");
  }
  if (!isRecord(raw) || raw.v !== 1) {
    throw new Error("Profile version is not supported.");
  }
  const name = profileName(raw.name);
  if (!name) throw new Error("Profile name is missing or too long.");
  const config = normalizeChatBackgroundConfig(raw.config);
  if (!config) throw new Error("Profile config is invalid.");
  const images = normalizeImages(raw.images);
  if (config.source?.kind === "image") {
    const hash = hashReference(config.source.path);
    if (!hash || !images[hash]) {
      throw new Error("Profile image is missing.");
    }
  }
  return { name, config, images };
}

/** Writes the embedded images, then stores the profile with real paths. */
export async function importProfile(text: string): Promise<BackgroundProfile> {
  const parsed = parseProfileExport(text);
  const store = loadProfileStore();
  if (store.profiles.length >= PROFILE_MAX_COUNT) {
    throw new Error("Profile limit reached.");
  }
  const config = cloneConfig(parsed.config);
  if (config.source?.kind === "image") {
    const hash = hashReference(config.source.path);
    if (!hash) throw new Error("Profile image is missing.");
    const bytes = bytesFromBase64(parsed.images[hash]?.data ?? "");
    if (bytes.length === 0 || bytes.length > PROFILE_MAX_IMAGE_BYTES) {
      throw new Error("Profile image is too large.");
    }
    const path = await invoke<string>(
      "save_profile_background_bytes",
      bytes,
    );
    config.source = { kind: "image", path };
  }
  const profile: BackgroundProfile = {
    id: newId(),
    name: parsed.name,
    config,
    createdAt: Date.now(),
  };
  if (!saveProfileStore({ ...store, profiles: [profile, ...store.profiles] })) {
    throw new Error("Profiles could not be saved.");
  }
  return profile;
}

export async function importProfileFromFile(
  path: string,
): Promise<BackgroundProfile> {
  const text = await invoke<string>("load_appearance_profile", { path });
  return importProfile(text);
}

export async function exportProfileToFile(
  profile: BackgroundProfile,
  path: string,
): Promise<void> {
  const json = await buildProfileExport(profile);
  await invoke<void>("save_appearance_profile", { path, json });
}
