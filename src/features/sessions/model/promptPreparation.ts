import { applyFileMentionsToTurn } from "../../files/model/fileMentions";
import { applyNotesToTurn } from "../../notes";
import {
  applySkillsToTurn,
  warmNativeSkills,
  isNativeCommandPrompt,
  type PreparedSkills,
  type SkillCatalogContext,
} from "../../skills/model/skills";
import { nativeCommandPrompt } from "../../../integrations/harness/core/nativeCommands";

export type PreparedPrompt = PreparedSkills;

export async function preparePrompt(
  text: string,
  context: SkillCatalogContext,
): Promise<PreparedPrompt> {
  warmNativeSkills(context);
  if (isNativeCommandPrompt(text, context.harness))
    return { text: nativeCommandPrompt(context.harness, text), skillIds: [] };
  const withFiles = await applyFileMentionsToTurn(text, context.cwd);
  const withNotes = await applyNotesToTurn(withFiles);
  return applySkillsToTurn(withNotes, context);
}
