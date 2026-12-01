import { invalidateProjectFiles } from "../../files/model/fileIndex";
import { joinPath } from "../../../shared/lib/paths";
import { isLocalProject } from "../../projects/model/recents";
import { loadLocale, t as translate } from "../../../shared/lib/locale";
import {
  ensureSkillDir,
  readSkillText,
  skillHome,
  writeSkillText,
} from "./skillsFs";
import { invalidateSkills } from "./skillsCatalog";

const SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugSkillName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
}

export function isValidSkillName(name: string): boolean {
  return SKILL_NAME_RE.test(name) && name.length <= 64;
}

export function titleFromSkillName(name: string): string {
  return name
    .split("-")
    .filter(Boolean)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(" ");
}

export function blankSkillMarkdown(name: string): string {
  const title = titleFromSkillName(name);
  const words = name.replace(/-/g, " ");
  return `---
name: ${name}
description: ${title}. Use when the user asks to ${words}.
---

# ${title}

## Instructions

`;
}

export async function createBlankSkill(input: {
  cwd: string;
  name: string;
  scope: "project" | "user";
}): Promise<string> {
  const name = slugSkillName(input.name);
  if (!isValidSkillName(name)) {
    throw new Error(translate(loadLocale(), "settings.skills.form.name_hint"));
  }
  const root =
    input.scope === "user" || !isLocalProject(input.cwd)
      ? await skillHome()
      : input.cwd;
  const relative = `.agents/skills/${name}`;
  const path = joinPath(root, `${relative}/SKILL.md`);
  // Never replace instructions the user already wrote with the blank template:
  // a new skill with an existing name is a mistake, not an update.
  const exists = await readSkillText(path).then(
    () => true,
    () => false,
  );
  if (exists) {
    throw new Error(
      translate(loadLocale(), "settings.skills.form.already_exists", { name }),
    );
  }
  await ensureSkillDir(root, relative);
  await writeSkillText(path, blankSkillMarkdown(name));
  invalidateSkills({ cwd: input.cwd });
  invalidateProjectFiles(input.cwd);
  return path;
}
