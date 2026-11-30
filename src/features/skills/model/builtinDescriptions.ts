import { t as enT, type Translate, type LocaleKey } from "../../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

/** Builtin slash commands ship with the app, so their copy is translatable. */
const BUILTIN_DESCRIPTION_KEYS: Record<string, LocaleKey> = {
  plan: "commands.plan",
  operator: "commands.operator",
  orchestrator: "commands.orchestrator",
  draft: "commands.draft",
  compact: "commands.compact",
  btw: "commands.btw",
  mcp: "commands.mcp",
  "add-to-folder": "commands.add_to_folder",
  "create-skill": "commands.create_skill",
};

export function builtinCommandDescription(
  invocation: string,
  description: string,
  tr: Translate = enTranslate,
): string {
  const key = BUILTIN_DESCRIPTION_KEYS[invocation];
  return key ? tr(key) : description;
}
