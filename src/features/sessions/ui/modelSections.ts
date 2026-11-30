import type { AgentModel } from "../model/models";
import { HARNESS_TITLE } from "../model/session";
import type { Translate } from "../../../shared/lib/locale";
import { upstreamProviderName } from "../../../integrations/harness/core/providerNames";
import { enTranslate } from "./modelSettingLabels";

export type ModelSection = {
  id: string;
  label: string;
  models: AgentModel[];
};

export const RECENT_SECTION_ID = "__recent__";
export const FAVORITE_SECTION_ID = "__favorite__";

export function isPinnedSection(id: string): boolean {
  return id === RECENT_SECTION_ID || id === FAVORITE_SECTION_ID;
}

const NATIVE_PROVIDER = /^([a-z0-9][a-z0-9._-]*)\//i;

/** Use the upstream provider when present, otherwise the model's harness. */
function sectionProvider(item: AgentModel): { id: string; name: string } {
  if (item.provider) return item.provider;
  // A cached or relayed catalog can carry the namespaced native id while
  // losing the provider object. Recover it from the prefix so, for example,
  // `opencode-go/hy4-flash-free` is not folded into the harness's own group.
  const prefix = NATIVE_PROVIDER.exec(item.nativeId ?? "")?.[1];
  if (prefix && prefix !== item.harness) {
    return { id: prefix, name: upstreamProviderName(prefix) };
  }
  return { id: item.harness, name: HARNESS_TITLE[item.harness] };
}

/** Favorites and recents pinned on top, then one collapsible group per provider. */
export function buildSections(
  models: AgentModel[],
  recents: AgentModel[],
  favorites: AgentModel[],
  tr: Translate = enTranslate,
): ModelSection[] {
  const sections: ModelSection[] = [];
  if (favorites.length > 0) {
    sections.push({
      id: FAVORITE_SECTION_ID,
      label: tr("model.section.favorites"),
      models: favorites,
    });
  }
  if (recents.length > 0) {
    sections.push({
      id: RECENT_SECTION_ID,
      label: tr("model.section.recent"),
      models: recents,
    });
  }

  const harnesses = new Set(models.map((item) => item.harness));
  const splitByHarness = harnesses.size > 1;
  const groups = new Map<string, ModelSection>();
  for (const item of models) {
    const provider = sectionProvider(item);
    const id = splitByHarness ? `${item.harness}:${provider.id}` : provider.id;
    const label = splitByHarness
      ? item.provider
        ? `${HARNESS_TITLE[item.harness]} · ${provider.name}`
        : HARNESS_TITLE[item.harness]
      : provider.name;
    let group = groups.get(id);
    if (!group) {
      group = { id, label, models: [] };
      groups.set(id, group);
      sections.push(group);
    }
    group.models.push(item);
  }
  return sections;
}

/** Visible rows in keyboard order: every expanded section's models, in section order. */
export function flattenExpanded(
  sections: ModelSection[],
  isExpanded: (id: string) => boolean,
): AgentModel[] {
  return sections
    .filter((section) => isExpanded(section.id))
    .flatMap((section) => section.models);
}

const SECTIONS_KEY = "kernelcode.modelPickerSections";

/** No saved state yet = no preference, so defaults decide what starts open. */
export function loadOpenModelSections(): Set<string> | null {
  try {
    const raw = localStorage.getItem(SECTIONS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const ids = parsed.filter(
      (item): item is string => typeof item === "string" && item !== "",
    );
    return new Set(ids);
  } catch {
    return null;
  }
}

/**
 * Index of the next row the keyboard cursor can rest on, cycling in the
 * given direction. Disabled rows are skipped; `-1` when every row is
 * disabled or the list is empty.
 */
export function nextAvailableIndex(
  rows: readonly AgentModel[],
  from: number,
  direction: 1 | -1,
  available: (row: AgentModel) => boolean,
): number {
  const length = rows.length;
  if (length === 0) return -1;
  for (let step = 1; step <= length; step += 1) {
    const index = (((from + direction * step) % length) + length) % length;
    if (available(rows[index])) return index;
  }
  return -1;
}

export function saveOpenModelSections(open: Set<string>): void {
  try {
    localStorage.setItem(SECTIONS_KEY, JSON.stringify([...open]));
  } catch {
    // private mode / quota
  }
}
