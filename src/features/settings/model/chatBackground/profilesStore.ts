import { readJson, writeJsonStrict } from "../storage";
import {
  normalizeChatBackgroundConfig,
  type ChatBackgroundConfig,
} from "./config";
import { normalizeSchedule } from "./profilesSchedule";
import {
  cloneConfig,
  emptyStore,
  isRecord,
  newId,
  PROFILES_KEY,
  PROFILES_VERSION,
  PROFILE_MAX_COUNT,
  profileName,
  type BackgroundProfile,
  type BackgroundProfileSchedule,
  type BackgroundProfileStore,
} from "./profilesShared";

function storedVersion(): number | null {
  const raw = readJson<unknown>(PROFILES_KEY, null);
  return isRecord(raw) && typeof raw.v === "number" ? raw.v : null;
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

export function profileBackgroundImagePaths(): string[] {
  return loadProfileStore().profiles.flatMap((profile) =>
    profile.config.source?.kind === "image" ? [profile.config.source.path] : [],
  );
}
