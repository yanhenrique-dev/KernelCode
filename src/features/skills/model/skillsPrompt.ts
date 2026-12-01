import { isMarkdownBlockquotePosition } from "../../sessions/model/quoteDraft";
import { CREATE_SKILL_BODY } from "./createSkill";
import { readSkillText } from "./skillsFs";
import { hasNativeCommands, loadSkills } from "./skillsCatalog";
import type {
  BuiltinSkill,
  FileSkill,
  Skill,
  SkillCatalogContext,
} from "./skillsTypes";

const SKILL_TOKEN_RE =
  /(^|\s)\/([a-z0-9]+(?:-[a-z0-9]+)*(?::[a-z0-9]+(?:-[a-z0-9]+)*)?)(?=\s|$)/g;

export function skillNamesInText(text: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  SKILL_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SKILL_TOKEN_RE.exec(text))) {
    const name = match[2];
    const start = match.index + (match[1]?.length ?? 0);
    if (!name || seen.has(name) || isMarkdownBlockquotePosition(text, start)) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }
  return names;
}

export type SkillTextPart = {
  text: string;
  skill: boolean;
};

/** Split composer text so known `/skill` tokens can be highlighted. */
export function skillTextParts(
  text: string,
  names: ReadonlySet<string>,
): SkillTextPart[] {
  if (!text) return [];
  if (names.size === 0) return [{ text, skill: false }];

  const parts: SkillTextPart[] = [];
  const push = (value: string, skill: boolean) => {
    if (!value) return;
    const last = parts[parts.length - 1];
    if (last && last.skill === skill) {
      last.text += value;
      return;
    }
    parts.push({ text: value, skill });
  };

  SKILL_TOKEN_RE.lastIndex = 0;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = SKILL_TOKEN_RE.exec(text))) {
    const name = match[2];
    const lead = match[1] ?? "";
    const start = match.index + lead.length;
    if (
      !name ||
      !names.has(name) ||
      isMarkdownBlockquotePosition(text, start)
    ) {
      continue;
    }
    const end = start + 1 + name.length;
    push(text.slice(cursor, start), false);
    push(text.slice(start, end), true);
    cursor = end;
  }
  push(text.slice(cursor), false);
  return parts;
}

export function injectSkillPrompt(
  text: string,
  skills: Skill[],
  bodies: Record<string, string>,
): string {
  const blocks: string[] = [];
  const seen = new Set<string>();
  for (const skill of skills) {
    if (seen.has(skill.name)) continue;
    seen.add(skill.name);
    const body = bodies[skill.name]?.trim();
    if (!body) continue;
    blocks.push(`## /${skill.name}\n\n${body}`);
  }
  if (blocks.length === 0) return text;
  return [
    "The user invoked skill(s) with /name. Follow every instruction in each skill body.",
    "",
    blocks.join("\n\n"),
    "",
    "---",
    "",
    text,
  ].join("\n");
}

export type PreparedSkills = {
  /** Prompt text after skill handling (inline bodies or token stripping). */
  text: string;
  /** Server-side skill ids to attach on the v2 prompt (opencode only). */
  skillIds: string[];
};

/** Removes `/skill` tokens from the text once the ids are attached instead. */
export function stripSkillTokens(
  text: string,
  invocations: readonly string[],
): string {
  if (invocations.length === 0) return text;
  const alternation = invocations
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const match = new RegExp(`(^|\\s)/(${alternation})(?=\\s|$)`, "g");
  return text
    .replace(match, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export async function applySkillsToTurn(
  text: string,
  context: SkillCatalogContext,
): Promise<PreparedSkills> {
  if (hasNativeCommands(context.harness)) return { text, skillIds: [] };
  const names = skillNamesInText(text);
  if (names.length === 0) return { text, skillIds: [] };
  const catalog = await loadSkills(context);
  const picked: Array<FileSkill | BuiltinSkill> = [];
  for (const name of names) {
    const skill = catalog.find((item) => item.invocation === name);
    if (skill?.kind === "file" || skill?.kind === "builtin") {
      picked.push(skill);
    }
  }
  if (picked.length === 0) return { text, skillIds: [] };
  const bodies: Record<string, string> = {};
  await Promise.all(
    picked.map(async (skill) => {
      bodies[skill.name] = await readSkillBody(skill);
    }),
  );
  const filePicked = picked.filter(
    (skill): skill is FileSkill => skill.kind === "file",
  );
  if (context.harness === "opencode" && filePicked.length > 0) {
    // v2 loads skill bodies server-side from the attached ids; only local
    // builtin skills (no server id) keep their inlined body.
    const builtinPicked = picked.filter(
      (skill): skill is BuiltinSkill => skill.kind === "builtin",
    );
    let rest = stripSkillTokens(
      text,
      filePicked.map((skill) => skill.invocation),
    );
    if (builtinPicked.length > 0) {
      rest = injectSkillPrompt(rest, builtinPicked, bodies);
    }
    return {
      text: rest,
      skillIds: filePicked.map((skill) => skill.invocation),
    };
  }
  return { text: injectSkillPrompt(text, picked, bodies), skillIds: [] };
}

type SkillLoader = typeof loadSkills;

export function warmNativeSkills(
  context: SkillCatalogContext,
  load: SkillLoader = loadSkills,
): void {
  if (!hasNativeCommands(context.harness)) return;
  void load(context).catch(() => undefined);
}

export async function readSkillBody(
  skill: FileSkill | BuiltinSkill,
): Promise<string> {
  if (skill.kind === "builtin") return CREATE_SKILL_BODY;
  try {
    return await readSkillText(skill.path);
  } catch {
    return `Skill "${skill.name}" could not be read from ${skill.path}.`;
  }
}
