import type { LocaleKey } from "../../../shared/lib/locale";
import type { SettingsSectionId } from "./catalogSections";

/** What the page and the search need to know before showing a row. */
export type SettingsVisibilityContext = { inset: boolean };

/**
 * One searchable control. `id` is the row's `data-setting-id` in SettingsView,
 * which is also what Settings scrolls to when it opens on an anchor.
 */
export type SettingsEntry = {
  id: string;
  section: SettingsSectionId;
  label: string;
  /** Catalog key for the localized label; falls back to `label`. */
  labelKey?: LocaleKey;
  keywords?: string;
  /** Rows only one workspace layout has. Omitted means every layout. */
  visibleWhen?: (context: SettingsVisibilityContext) => boolean;
};
