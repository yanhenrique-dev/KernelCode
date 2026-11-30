import {
  LEGACY_MASCOT_COUNT,
  PROJECT_MASCOTS,
  mascotPath,
  type ProjectMascot,
} from "./projectMascots";
import { migrateTabGroupMascotNames } from "../../workspace/model/tabGroups";

export type CustomPet = {
  name: string;
  rest: string[];
  talk: string[];
};

const CUSTOM_PETS_KEY = "kernelcode.pets.custom";
const CUSTOM_PETS_RENAMES_KEY = "kernelcode.pets.renames";
const HIDDEN_PETS_KEY = "kernelcode.pets.hidden";

const PETS_KEYS = new Set([
  CUSTOM_PETS_KEY,
  CUSTOM_PETS_RENAMES_KEY,
  HIDDEN_PETS_KEY,
]);

export const PETS_CHANGE_EVENT = "kernelcode:pets-change";

function notifyPetsChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PETS_CHANGE_EVENT));
}

/** Pets reach this window and any other window on the same profile. */
export function subscribePets(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || PETS_KEYS.has(event.key)) onStoreChange();
  };
  window.addEventListener(PETS_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(PETS_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function readJsonArray(key: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  notifyPetsChanged();
  return true;
}

function writeJsonArray(key: string, value: unknown[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readRenameMap(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(CUSTOM_PETS_RENAMES_KEY) ?? "{}",
    );
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] =>
          typeof entry[0] === "string" && typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

function writeRenameMap(value: Record<string, string>): boolean {
  try {
    localStorage.setItem(CUSTOM_PETS_RENAMES_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const GRID_SIZE = 8;

export function validatePetName(
  raw: unknown,
  taken: ReadonlySet<string>,
): string | null {
  if (typeof raw !== "string") return null;
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug || slug.length > 24 || taken.has(slug)) return null;
  return slug;
}

export function validatePetGrid(rows: unknown): string[] | null {
  if (!Array.isArray(rows) || rows.length !== GRID_SIZE) return null;
  const normalized: string[] = [];
  for (const row of rows) {
    if (typeof row !== "string" || row.length !== GRID_SIZE) return null;
    if (!/^[#.]+$/.test(row)) return null;
    normalized.push(row);
  }
  return normalized;
}

export function validateCustomPet(
  value: unknown,
  taken: ReadonlySet<string>,
): CustomPet | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const name = validatePetName(record.name, taken);
  const rest = validatePetGrid(record.rest);
  const talk = validatePetGrid(record.talk);
  if (!name || !rest || !talk) return null;
  return { name, rest, talk };
}

function availableCustomName(
  base: string,
  taken: ReadonlySet<string>,
): string | null {
  const stem = base.slice(0, 18);
  for (let suffix = 1; suffix < 1000; suffix += 1) {
    const candidate =
      suffix === 1 ? `${stem}-custom` : `${stem}-custom-${suffix}`;
    if (candidate.length <= 24 && !taken.has(candidate)) return candidate;
  }
  return null;
}

function normalizedEntryName(entry: unknown): string | null {
  if (!entry || typeof entry !== "object") return null;
  const name = (entry as Record<string, unknown>).name;
  return typeof name === "string" ? validatePetName(name, new Set()) : null;
}

export function loadCustomPets(): CustomPet[] {
  const raw = readJsonArray(CUSTOM_PETS_KEY);
  const valid: CustomPet[] = [];
  const builtInNames = new Set(PROJECT_MASCOTS.map((mascot) => mascot.name));
  const taken = new Set(builtInNames);
  const renames = readRenameMap();
  for (const entry of raw) {
    const normalizedName = normalizedEntryName(entry);
    const collides =
      normalizedName !== null && builtInNames.has(normalizedName);
    const pendingReplacement =
      normalizedName &&
      Object.prototype.hasOwnProperty.call(renames, normalizedName)
        ? renames[normalizedName]
        : null;
    const replacement =
      normalizedName && collides
        ? (pendingReplacement ?? availableCustomName(normalizedName, taken))
        : null;
    const candidate =
      replacement && normalizedName
        ? { ...(entry as Record<string, unknown>), name: replacement }
        : entry;
    const pet = validateCustomPet(candidate, taken);
    if (!pet) continue;
    if (collides && normalizedName) renames[normalizedName] = pet.name;
    taken.add(pet.name);
    valid.push(pet);
  }
  if (Object.keys(renames).length > 0) {
    if (!writeRenameMap(renames)) return valid;
    if (writeJsonArray(CUSTOM_PETS_KEY, valid)) {
      if (migrateTabGroupMascotNames(renames)) writeRenameMap({});
    }
  }
  return valid;
}

/** Saves the pet; false means storage rejected it and nothing changed. */
export function saveCustomPet(pet: CustomPet): boolean {
  const next = loadCustomPets().filter((item) => item.name !== pet.name);
  next.push(pet);
  return writeJson(CUSTOM_PETS_KEY, next);
}

export function deleteCustomPet(name: string): boolean {
  const current = loadCustomPets();
  const next = current.filter((pet) => pet.name !== name);
  if (next.length === current.length) return false;
  return writeJson(CUSTOM_PETS_KEY, next);
}

export function loadHiddenPets(): string[] {
  const builtIn = new Set(PROJECT_MASCOTS.map((mascot) => mascot.name));
  return readJsonArray(HIDDEN_PETS_KEY).filter(
    (name): name is string => typeof name === "string" && builtIn.has(name),
  );
}

function saveHiddenPets(names: readonly string[]): boolean {
  return writeJson(HIDDEN_PETS_KEY, [...names]);
}

export function setPetHidden(name: string, hidden: boolean): boolean {
  const builtIn = new Set(PROJECT_MASCOTS.map((mascot) => mascot.name));
  if (!builtIn.has(name)) return false;
  const next = new Set(loadHiddenPets());
  if (hidden) next.add(name);
  else next.delete(name);
  return saveHiddenPets([...next]);
}

export function restoreHiddenPets(): boolean {
  return saveHiddenPets([]);
}

function toMascot(pet: CustomPet): ProjectMascot {
  return {
    name: pet.name,
    rest: pet.rest,
    talk: pet.talk,
    restPath: mascotPath(pet.rest),
    talkPath: mascotPath(pet.talk),
  };
}

/** Every picker-callable mascot: built-ins minus hidden, then custom pets. */
export function effectivePets(): ProjectMascot[] {
  const hidden = new Set(loadHiddenPets());
  return [
    ...PROJECT_MASCOTS.filter((mascot) => !hidden.has(mascot.name)),
    ...loadCustomPets().map(toMascot),
  ];
}

/** The mascot an identity shows: an explicit pet, then an explicit built-in,
 *  then a stable hash into the original ten. Unknown names never crash. */
export function resolveEffectiveMascot(
  project: string,
  name?: string | null,
): ProjectMascot {
  if (name) {
    const custom = loadCustomPets().find((pet) => pet.name === name);
    if (custom) return toMascot(custom);
    const builtIn = PROJECT_MASCOTS.find((mascot) => mascot.name === name);
    if (builtIn) return builtIn;
  }
  let hash = 0;
  for (let i = 0; i < project.length; i++) {
    hash = (hash * 131 + project.charCodeAt(i)) >>> 0;
  }
  return PROJECT_MASCOTS[hash % LEGACY_MASCOT_COUNT];
}
