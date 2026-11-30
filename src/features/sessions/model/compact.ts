import type { BuiltinSkill } from "../../skills/model/skills";
import { builtinCommand, isStandaloneCommand } from "./commandSpec";

export const COMPACT_COMMAND: BuiltinSkill = builtinCommand(
  "compact",
  "Summarize older conversation context to free space.",
);

/** Match the standalone composer command without consuming ordinary prompt text. */
export function isCompactCommand(text: string): boolean {
  return isStandaloneCommand(text, "compact");
}
