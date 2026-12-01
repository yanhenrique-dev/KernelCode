import { HARNESSES, type HarnessId } from "./harness";

const FAVORITES_KEY = "kernelcode.favoriteModels";
const HIDDEN_PICKER_PROVIDERS_KEY = "kernelcode.hiddenPickerProviders";
const LAST_MODEL_KEY = "kernelcode.lastModel";
const LAST_MODEL_SETTINGS_KEY = "kernelcode.lastModelSettings";
const DEFAULT_MODELS_KEY = "kernelcode.defaultModels";
const RECENT_MODELS_KEY = "kernelcode.recentModels";

export const RECENT_MODEL_LIMIT = 6;

export type LastModelChoice = {
  harness: HarnessId;
  model: string;
};

let pickerVisibilityVersion = 0;
const pickerVisibilityListeners = new Set<() => void>();

function emitPickerVisibility() {
  pickerVisibilityVersion += 1;
  for (const listener of pickerVisibilityListeners) listener();
}

export function subscribePickerVisibility(
  onStoreChange: () => void,
): () => void {
  pickerVisibilityListeners.add(onStoreChange);
  return () => {
    pickerVisibilityListeners.delete(onStoreChange);
  };
}

export function getPickerVisibilitySnapshot(): number {
  return pickerVisibilityVersion;
}

function isHarnessId(value: string): value is HarnessId {
  return HARNESSES.includes(value as HarnessId);
}

function isLastModelChoice(value: unknown): value is LastModelChoice {
  return (
    typeof value === "object" &&
    value != null &&
    "harness" in value &&
    "model" in value &&
    typeof (value as LastModelChoice).harness === "string" &&
    typeof (value as LastModelChoice).model === "string" &&
    isHarnessId((value as LastModelChoice).harness)
  );
}

export function loadLastModelSettings(): Record<string, string> {
  const parsed = readStoredJson(LAST_MODEL_SETTINGS_KEY);
  return parsed === undefined ? {} : parseStringRecord(parsed);
}

export function saveLastModelSettings(
  settings: Record<string, string>,
  mode: "overwrite" | "fill" = "overwrite",
) {
  const prev = loadLastModelSettings();
  const incoming = parseStringRecord(settings);
  const next =
    mode === "fill" ? { ...incoming, ...prev } : { ...prev, ...incoming };
  try {
    localStorage.setItem(LAST_MODEL_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota
  }
}

export function loadFavoriteModels(): string[] {
  const parsed = readStoredJson(FAVORITES_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((id): id is string => typeof id === "string");
}

export function saveFavoriteModels(ids: string[]) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
  } catch {
    // private mode / quota
  }
}

/** Add or remove a favorite, keeping insertion order. */
export function toggleFavoriteModels(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

export function loadHiddenPickerProviders(): HarnessId[] {
  const parsed = readStoredJson(HIDDEN_PICKER_PROVIDERS_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (id): id is HarnessId => typeof id === "string" && isHarnessId(id),
  );
}

export function isPickerProviderVisible(id: HarnessId): boolean {
  return !loadHiddenPickerProviders().includes(id);
}

export function savePickerProviderVisible(id: HarnessId, visible: boolean) {
  const hidden = new Set(loadHiddenPickerProviders());
  if (visible) hidden.delete(id);
  else hidden.add(id);
  try {
    localStorage.setItem(
      HIDDEN_PICKER_PROVIDERS_KEY,
      JSON.stringify([...hidden]),
    );
  } catch {
    // private mode / quota
  }
  emitPickerVisibility();
}

export function loadDefaultModels(): Partial<Record<HarnessId, string>> {
  const parsed = readStoredJson(DEFAULT_MODELS_KEY);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const out: Partial<Record<HarnessId, string>> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (isHarnessId(key) && typeof value === "string" && value) {
      out[key] = value;
    }
  }
  return out;
}

export function saveDefaultModel(harness: HarnessId, model: string) {
  const next = { ...loadDefaultModels(), [harness]: model };
  try {
    localStorage.setItem(DEFAULT_MODELS_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota
  }
}

export function loadLastModelChoice(): LastModelChoice | null {
  const parsed = readStoredJson(LAST_MODEL_KEY);
  return isLastModelChoice(parsed) ? parsed : null;
}

function writeLastModelChoice(harness: HarnessId, model: string) {
  try {
    localStorage.setItem(LAST_MODEL_KEY, JSON.stringify({ harness, model }));
  } catch {
    // private mode / quota
  }
}

export function saveLastModelChoice(harness: HarnessId, model: string) {
  saveDefaultModel(harness, model);
  writeLastModelChoice(harness, model);
}

export function loadRecentModelChoices(): LastModelChoice[] {
  const parsed = readStoredJson(RECENT_MODELS_KEY);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const choices: LastModelChoice[] = [];
  for (const item of parsed) {
    if (!isLastModelChoice(item)) continue;
    const choice = item;
    const key = `${choice.harness}\0${choice.model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    choices.push(choice);
    if (choices.length === RECENT_MODEL_LIMIT) break;
  }
  return choices;
}

export function saveRecentModelChoice(
  harness: HarnessId,
  model: string,
): LastModelChoice[] {
  const next = [
    { harness, model },
    ...loadRecentModelChoices().filter(
      (choice) => choice.harness !== harness || choice.model !== model,
    ),
  ].slice(0, RECENT_MODEL_LIMIT);
  try {
    localStorage.setItem(RECENT_MODELS_KEY, JSON.stringify(next));
  } catch {
    // private mode / quota
  }
  // The picker is the user's explicit choice; remember it for next session.
  writeLastModelChoice(harness, model);
  return next;
}

/** Stored JSON that is missing or corrupt reads as absent for every loader. */
function readStoredJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function parseStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") out[key] = entry;
  }
  return out;
}
