import { type LocaleKey, type Translate } from "../../../shared/lib/locale";
import { SETTINGS_INDEX } from "./catalogEntries";
import {
  SETTINGS_SECTIONS,
  settingsSectionLabel,
  type SettingsSectionId,
} from "./catalogSections";
import type { SettingsVisibilityContext } from "./catalogTypes";
import { enTranslate } from "./translate";

export type SettingsSearchResult = {
  section: SettingsSectionId;
  sectionLabel: string;
  /** Row to scroll to, or `null` when the whole section matched. */
  settingId: string | null;
  label: string;
};

/** Ranks a label/keyword pair against a lowercased needle; `null` means no match. */
function matchScore(
  needle: string,
  label: string,
  keywords?: string,
): number | null {
  const lower = label.toLowerCase();
  if (lower.startsWith(needle)) return 0;
  if (lower.includes(needle)) return 1;
  if (keywords?.toLowerCase().includes(needle)) return 2;
  return null;
}

export function isSettingVisible(
  id: string,
  context: SettingsVisibilityContext,
): boolean {
  const entry = SETTINGS_INDEX.find((item) => item.id === id);
  return entry?.visibleWhen ? entry.visibleWhen(context) : true;
}

/** Individual settings first, then whole sections, so a row wins its own name. */
export function searchSettings(
  query: string,
  limit = 8,
  visibility?: SettingsVisibilityContext,
  tr: Translate = enTranslate,
): SettingsSearchResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const count = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 8;
  const scored: { score: number; result: SettingsSearchResult }[] = [];

  for (const entry of SETTINGS_INDEX) {
    if (visibility && entry.visibleWhen && !entry.visibleWhen(visibility))
      continue;
    const label = entry.labelKey ? tr(entry.labelKey) : entry.label;
    const score = matchScore(needle, label, entry.keywords);
    if (score == null) continue;
    scored.push({
      score,
      result: {
        section: entry.section,
        sectionLabel: settingsSectionLabel(entry.section, tr),
        settingId: entry.id,
        label,
      },
    });
  }

  for (const section of SETTINGS_SECTIONS) {
    const score = matchScore(
      needle,
      tr(`settings.section.${section.id}.label` as LocaleKey),
      `${tr(
        `settings.section.${section.id}.description` as LocaleKey,
      )} ${section.keywords ?? ""}`,
    );
    if (score == null) continue;
    scored.push({
      score: score + 0.5,
      result: {
        section: section.id,
        settingId: null,
        sectionLabel: tr(`settings.section.${section.id}.label` as LocaleKey),
        label: tr(`settings.section.${section.id}.label` as LocaleKey),
      },
    });
  }

  return scored
    .sort(
      (a, b) =>
        a.score - b.score || a.result.label.localeCompare(b.result.label),
    )
    .slice(0, count)
    .map((item) => item.result);
}
