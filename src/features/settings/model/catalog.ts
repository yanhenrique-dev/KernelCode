/**
 * The sections of Settings and the rows inside them, plus the search that
 * finds a row by name.
 *
 * The modules beside this file hold the pieces; this stays the public entry
 * point so imports and persisted settings keep working unchanged.
 */
export {
  SETTINGS_GROUPS,
  SETTINGS_SECTIONS,
  sectionDescriptionKey,
  sectionLabelKey,
  settingsSectionDescription,
  settingsSectionLabel,
  settingsSectionsByGroup,
  type SettingsSectionId,
} from "./catalogSections";
export { SETTINGS_INDEX } from "./catalogEntries";
export type { SettingsVisibilityContext } from "./catalogTypes";
export {
  isSettingVisible,
  searchSettings,
  type SettingsSearchResult,
} from "./catalogSearch";
