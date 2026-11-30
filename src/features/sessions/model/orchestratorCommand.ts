import type { BuiltinSkill } from "../../skills/model/skills";
import { builtinCommand, consumeLeadingCommand } from "./commandSpec";

export const ORCHESTRATOR_COMMAND: BuiltinSkill = builtinCommand(
  "orchestrator",
  "Plan and coordinate agent work.",
);

/** Consume `/orchestrator` when it is used as the leading composer command. */
export function consumeOrchestratorCommand(text: string): {
  text: string;
  matched: boolean;
} {
  const rest = consumeLeadingCommand(text, "orchestrator");
  if (rest === null) return { text, matched: false };
  return { text: rest, matched: true };
}
