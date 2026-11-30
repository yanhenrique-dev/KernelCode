import type { HarnessId } from "../model/session";
import type { Skill } from "../../skills/model/skills";
import { BTW_COMMAND, supportsBtwHarness } from "../model/btw";
import { COMPACT_COMMAND } from "../model/compact";
import { DRAFT_COMMAND } from "../model/draftCommand";
import { GOAL_COMMAND } from "../model/goalCommand";
import { MCP_COMMAND } from "../model/mcpCommand";
import { OPERATOR_COMMAND } from "../model/operatorCommand";
import { ORCHESTRATOR_COMMAND } from "../model/orchestratorCommand";
import { PLAN_COMMAND } from "../model/plan";
import { SESSION_FOLDER_COMMAND } from "../model/sessionFolderCommand";

// Kept at module scope: the filter below runs once per skill on every rebuild
// of the slash menu, so the excluded-name lists must not be reallocated there.
const EXCLUDED_SKILL_NAMES = new Set([
  OPERATOR_COMMAND.name,
  "mono",
  "kernelcode",
]);
const EXCLUDED_COMMAND_NAMES = new Set([
  PLAN_COMMAND.name,
  COMPACT_COMMAND.name,
  SESSION_FOLDER_COMMAND.name,
  MCP_COMMAND.name,
  ORCHESTRATOR_COMMAND.name,
  DRAFT_COMMAND.name,
  BTW_COMMAND.name,
]);

type Options = {
  remote: boolean;
  remotePlan: boolean;
  hideTopBar: boolean;
  canSaveDraft: boolean;
  harness: HarnessId;
  skills: Skill[];
};

/** The slash menu: host commands, then the project's skills. */
export function composerSlashItems({
  remote,
  remotePlan,
  hideTopBar,
  canSaveDraft,
  harness,
  skills,
}: Options): Skill[] {
  if (remote) return [...(remotePlan ? [PLAN_COMMAND] : []), COMPACT_COMMAND];
  return [
    SESSION_FOLDER_COMMAND,
    MCP_COMMAND,
    OPERATOR_COMMAND,
    ...(hideTopBar ? [] : [ORCHESTRATOR_COMMAND]),
    PLAN_COMMAND,
    ...(skills.some((skill) => skill.name === GOAL_COMMAND.name)
      ? []
      : [GOAL_COMMAND]),
    ...(canSaveDraft ? [DRAFT_COMMAND] : []),
    COMPACT_COMMAND,
    ...(supportsBtwHarness(harness) ? [BTW_COMMAND] : []),
    ...skills.filter(
      (skill) =>
        !EXCLUDED_SKILL_NAMES.has(skill.name) &&
        (skill.kind === "native" || !EXCLUDED_COMMAND_NAMES.has(skill.name)),
    ),
  ];
}
