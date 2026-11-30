import {
  createPath,
  homeDir,
  listSkills,
  readTextFile,
  writeTextFile,
  type DiscoveredSkill,
} from "../../../platform/tauri/fs";

export type { DiscoveredSkill };

/** Skill discovery and editing, behind one port instead of five raw calls. */
export function discoverSkills(
  cwd: string,
  disabled: string[],
): Promise<DiscoveredSkill[]> {
  return listSkills(cwd, disabled);
}

export function readSkillText(path: string): Promise<string> {
  return readTextFile(path);
}

export function skillHome(): Promise<string> {
  return homeDir();
}

export function ensureSkillDir(root: string, relative: string): Promise<string> {
  return createPath(root, relative, true);
}

export function writeSkillText(path: string, text: string): Promise<void> {
  return writeTextFile(path, text);
}
