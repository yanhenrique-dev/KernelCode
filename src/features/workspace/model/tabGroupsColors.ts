import { notifyProjectPathsChanged } from "../../projects/model/recents";
import {
  COLOR_KEY,
  CUSTOM_COLOR_KEY,
  readRecord,
  writeRecord,
} from "./tabGroupsStorage";

/** Chrome-like palette — saturated enough to read on dark glass. */
export const TAB_GROUP_COLORS = [
  "hsl(210 8% 58%)",
  "hsl(211 92% 62%)",
  "hsl(12 80% 58%)",
  "hsl(45 90% 55%)",
  "hsl(142 55% 50%)",
  "hsl(330 70% 62%)",
  "hsl(280 55% 62%)",
  "hsl(175 55% 48%)",
  "hsl(25 85% 58%)",
] as const;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function tabGroupColor(project: string): string {
  let hash = 0;
  for (let i = 0; i < project.length; i++) {
    hash = (hash * 31 + project.charCodeAt(i)) >>> 0;
  }
  return TAB_GROUP_COLORS[(hash % (TAB_GROUP_COLORS.length - 1)) + 1];
}

export function loadTabGroupColors(): Record<string, number> {
  const raw = readRecord(COLOR_KEY);
  const out: Record<string, number> = {};
  for (const [project, value] of Object.entries(raw)) {
    const index = Number.parseInt(value, 10);
    if (index >= 0 && index < TAB_GROUP_COLORS.length) out[project] = index;
  }
  return out;
}

export function loadTabGroupCustomColors(): Record<string, string> {
  const raw = readRecord(CUSTOM_COLOR_KEY);
  const out: Record<string, string> = {};
  for (const [project, value] of Object.entries(raw)) {
    if (HEX_COLOR_RE.test(value)) out[project] = value.toLowerCase();
  }
  return out;
}

function writeTabGroupColorIndices(next: Record<string, number>): void {
  writeRecord(
    COLOR_KEY,
    Object.fromEntries(Object.entries(next).map(([k, v]) => [k, String(v)])),
  );
}

function writeTabGroupCustomColors(next: Record<string, string>): void {
  writeRecord(CUSTOM_COLOR_KEY, next);
}

function clearTabGroupColorIndex(project: string): void {
  const next = loadTabGroupColors();
  if (!(project in next)) return;
  delete next[project];
  writeTabGroupColorIndices(next);
}

function clearTabGroupCustomColor(project: string): void {
  const next = loadTabGroupCustomColors();
  if (!(project in next)) return;
  delete next[project];
  writeTabGroupCustomColors(next);
}

export function saveTabGroupColor(
  project: string,
  index: number | null,
): void {
  clearTabGroupCustomColor(project);
  const next = loadTabGroupColors();
  if (index == null) delete next[project];
  else next[project] = index;
  writeTabGroupColorIndices(next);
  notifyProjectPathsChanged();
}

export function saveTabGroupCustomColor(
  project: string,
  color: string | null,
): void {
  clearTabGroupColorIndex(project);
  const next = loadTabGroupCustomColors();
  if (color == null || !HEX_COLOR_RE.test(color)) delete next[project];
  else next[project] = color.toLowerCase();
  writeTabGroupCustomColors(next);
  notifyProjectPathsChanged();
}

export function resolveTabGroupColor(
  project: string,
  overrides?: Record<string, number>,
  customOverrides?: Record<string, string>,
  fallbackKey?: string,
): string {
  const custom = customOverrides?.[project];
  if (custom && HEX_COLOR_RE.test(custom)) return custom;

  const index = overrides?.[project];
  if (index != null && index >= 0 && index < TAB_GROUP_COLORS.length) {
    return TAB_GROUP_COLORS[index];
  }
  return tabGroupColor(fallbackKey || project);
}

export function resolveTabGroupCustomColor(
  project: string,
  overrides?: Record<string, string>,
): string | null {
  const custom = overrides?.[project];
  return custom && HEX_COLOR_RE.test(custom) ? custom : null;
}

export function resolveTabGroupColorIndex(
  project: string,
  overrides?: Record<string, number>,
  customOverrides?: Record<string, string>,
): number | null {
  if (resolveTabGroupCustomColor(project, customOverrides)) return null;

  const index = overrides?.[project];
  if (index != null && index >= 0 && index < TAB_GROUP_COLORS.length) {
    return index;
  }
  return null;
}
