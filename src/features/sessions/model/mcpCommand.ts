import type { BuiltinSkill } from "../../skills/model/skills";
import { builtinCommand, isStandaloneCommand } from "./commandSpec";

export const MCP_COMMAND: BuiltinSkill = builtinCommand(
  "mcp",
  "Find an MCP server for this message.",
);

export function isMcpCommand(text: string): boolean {
  return isStandaloneCommand(text, "mcp");
}
