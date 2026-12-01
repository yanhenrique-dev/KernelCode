import { invoke, readBinaryFile } from "./profilesBridge";
import {
  normalizeChatBackgroundConfig,
  type ChatBackgroundConfig,
} from "./config";
import {
  base64FromBytes,
  bytesFromBase64,
  hashReference,
  HASH_KEY,
  imageExtension,
  isSupportedImageExtension,
  sha256Hex,
} from "./profilesImage";
import { loadProfileStore, saveProfileStore } from "./profilesStore";
import {
  cloneConfig,
  isRecord,
  newId,
  profileName,
  PROFILE_MAX_COUNT,
  PROFILE_MAX_IMAGE_BYTES,
  PROFILE_MAX_IMAGES,
  PROFILE_MAX_JSON_BYTES,
  type BackgroundProfile,
} from "./profilesShared";

type ProfileImageExport = { ext: string; data: string };

type BackgroundProfileExport = {
  v: 1;
  name: string;
  config: ChatBackgroundConfig;
  images: Record<string, ProfileImageExport>;
};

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
    if (!isSupportedImageExtension(ext)) {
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
