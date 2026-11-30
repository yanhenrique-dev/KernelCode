import type { BuiltinSkill } from "../../skills/model/skills";
import { builtinCommand, consumeLeadingCommand } from "./commandSpec";

export const DRAFT_COMMAND: BuiltinSkill = builtinCommand(
  "draft",
  "Save this message without starting the agent.",
);

/** Consume `/draft` when it is used as the leading composer command. */
export function consumeDraftCommand(text: string): {
  text: string;
  matched: boolean;
} {
  const rest = consumeLeadingCommand(text, "draft");
  if (rest === null) return { text, matched: false };
  return { text: rest, matched: true };
}
