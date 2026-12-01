/**
 * Public entry point for file, builtin and native skills: the catalog,
 * slash-token prompt handling, and skill authoring. The types, discovery,
 * preferences, prompt assembly and creation live in focused modules beside
 * this file; this facade preserves the import path callers already use.
 */
import { invalidateSkills } from "./skillsCatalog";
import {
  SKILLS_CHANGE_EVENT,
  loadDisabledSkillPaths,
  notifySkillsChanged,
  writeDisabledSkillPaths,
} from "./skillsPreferences";

export {
  rankSkills,
  replaceSlashToken,
  slashTokenAt,
  type SlashToken,
} from "./slashCommands";

export {
  SKILLS_CHANGE_EVENT,
  loadDisabledSkillPaths,
};

export { invalidateSkills };

/** Persists visibility preferences, then drops cached catalogs and notifies
 *  open views. */
export function saveDisabledSkillPaths(paths: string[]): void {
  writeDisabledSkillPaths(paths);
  // The composer catalog caches per context; drop it so the next picker or
  // prompt sees the change immediately.
  invalidateSkills();
  notifySkillsChanged();
}

export type {
  BuiltinSkill,
  FileSkill,
  NativeSkill,
  Skill,
  SkillCatalogContext,
  SkillScope,
  SkillSource,
} from "./skillsTypes";

export { BUILTIN_CREATE_SKILL } from "./skillsTypes";

export {
  hasNativeCommands,
  isNativeCommandPrompt,
  loadSkills,
  mergeCatalog,
  peekSkills,
  skillCatalogKey,
  subscribeSkills,
} from "./skillsCatalog";

export {
  applySkillsToTurn,
  injectSkillPrompt,
  readSkillBody,
  skillNamesInText,
  skillTextParts,
  stripSkillTokens,
  warmNativeSkills,
  type PreparedSkills,
  type SkillTextPart,
} from "./skillsPrompt";

export {
  blankSkillMarkdown,
  createBlankSkill,
  isValidSkillName,
  slugSkillName,
  titleFromSkillName,
} from "./skillsAuthoring";
