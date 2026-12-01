import { loadLocale, t as translate } from "../../../shared/lib/locale";
import { projectKey } from "../../../shared/lib/paths";
import { notifyProjectPathsChanged } from "../../projects/model/recents";
import {
  APPEARANCE_KEYS,
  LABELS_CHANGED,
  LABEL_KEY,
  LOGO_KEY,
  MASCOT_KEY,
  readRecord,
  writeRecord,
} from "./tabGroupsStorage";

export const TAB_GROUP_LOGOS_CHANGED = "kernelcode:tab-group-logos-changed";

let logoDisplayRevision = 0;

export function tabGroupLogoDisplayRevision(): number {
  return logoDisplayRevision;
}

export function loadTabGroupLabels(): Record<string, string> {
  return readRecord(LABEL_KEY);
}

export function subscribeTabGroupLabels(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LABELS_CHANGED, onChange);
  return () => window.removeEventListener(LABELS_CHANGED, onChange);
}

function notifyTabGroupLabelsChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(LABELS_CHANGED));
}

export function saveTabGroupLabel(project: string, label: string): void {
  const trimmed = label.trim();
  const next = loadTabGroupLabels();
  if (!trimmed) delete next[project];
  else next[project] = trimmed;
  if (!writeRecord(LABEL_KEY, next)) return;
  notifyTabGroupLabelsChanged();
  notifyProjectPathsChanged();
}

export function loadTabGroupLogos(): Record<string, string> {
  return readRecord(LOGO_KEY);
}

export function saveTabGroupLogo(project: string, path: string | null): void {
  const next = loadTabGroupLogos();
  if (!path) delete next[project];
  else next[project] = path;
  writeRecord(LOGO_KEY, next);
}

export function loadTabGroupMascots(): Record<string, string> {
  return readRecord(MASCOT_KEY);
}

/** `null` restores the mascot picked from the project's name. */
export function saveTabGroupMascot(project: string, name: string | null): void {
  const next = loadTabGroupMascots();
  if (!name) delete next[project];
  else next[project] = name;
  writeRecord(MASCOT_KEY, next);
  notifyProjectPathsChanged();
}

/** Drops every saved appearance override for a project. */
export function clearTabGroupSettings(project: string): void {
  for (const key of APPEARANCE_KEYS) {
    const next = readRecord(key);
    if (!(project in next)) continue;
    delete next[project];
    if (writeRecord(key, next) && key === LABEL_KEY) {
      notifyTabGroupLabelsChanged();
    }
  }
}

/** Move project appearance overrides to the key derived from its new path. */
export function rebaseProjectTabGroupSettings(from: string, to: string): void {
  const oldKey = projectKey(from);
  const newKey = projectKey(to);
  if (oldKey === newKey) return;
  let labelsChanged = false;
  let logosChanged = false;
  for (const key of APPEARANCE_KEYS) {
    const next = readRecord(key);
    if (!(oldKey in next)) continue;
    if (!(newKey in next)) next[newKey] = next[oldKey];
    delete next[oldKey];
    if (!writeRecord(key, next)) continue;
    labelsChanged ||= key === LABEL_KEY;
    logosChanged ||= key === LOGO_KEY;
  }
  if (labelsChanged) notifyTabGroupLabelsChanged();
  if (logosChanged) notifyTabGroupLogosChanged();
}

export function resolveTabGroupMascot(
  project: string,
  overrides?: Record<string, string>,
): string | null {
  return overrides?.[project] ?? null;
}

export function resolveTabGroupLogo(
  project: string,
  overrides?: Record<string, string>,
): string | null {
  return overrides?.[project] ?? null;
}

/** Raw mascot read for the pet-rename migration: invalid JSON must not look
 *  like "no selections", or the pass would clear the renames it still needs. */
function readMascotRecord(): { ok: boolean; value: Record<string, string> } {
  try {
    const raw = localStorage.getItem(MASCOT_KEY);
    if (!raw) return { ok: true, value: {} };
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, value: {} };
    }
    return {
      ok: true,
      value: Object.fromEntries(
        Object.entries(parsed).filter(
          (entry): entry is [string, string] =>
            typeof entry[0] === "string" && typeof entry[1] === "string",
        ),
      ),
    };
  } catch {
    return { ok: false, value: {} };
  }
}

/** Applies pet renames to every saved project mascot. Called by customPets
 *  after it loads and finds a custom pet colliding with a built-in name. */
export function migrateTabGroupMascotNames(
  renames: Readonly<Record<string, string>>,
): boolean {
  const read = readMascotRecord();
  if (!read.ok) return false;
  const next = read.value;
  let changed = false;
  for (const [project, name] of Object.entries(next)) {
    if (!Object.prototype.hasOwnProperty.call(renames, name)) continue;
    const replacement = renames[name];
    if (!replacement) continue;
    next[project] = replacement;
    changed = true;
  }
  return changed ? writeRecord(MASCOT_KEY, next) : true;
}

export function notifyTabGroupLogosChanged(): void {
  logoDisplayRevision += 1;
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TAB_GROUP_LOGOS_CHANGED));
}

export function resolveTabGroupLabel(
  project: string,
  overrides?: Record<string, string>,
  fallback = translate(loadLocale(), "ws.group_default"),
): string {
  return overrides?.[project]?.trim() || fallback;
}
