import type {
  CommandContext,
  NativeCommand,
  NativeCommandProvider,
  NativeCommandSkill,
} from "../../core/nativeCommands";
import { listOpenCodeCommands, listOpenCodeSkills } from "./opencode";
import { isEqualOrInside } from "../../../../shared/lib/paths";

/**
 * The commands the running server resolves for a directory, so the `/` menu
 * offers what the agent can actually run — its built-ins (init, review, goal)
 * and the ones its config declares — instead of only what is on disk.
 *
 * The commands go to the server as typed: it owns their arguments, including
 * the `@`-style text and the `goal pause|resume|clear` subcommands.
 */
export const openCodeCommandProvider: NativeCommandProvider = {
  rawSlashCommands: true,
  async discover(context: CommandContext): Promise<NativeCommand[]> {
    const commands = await listOpenCodeCommands({ cwd: context.cwd });
    return commands.map((command) => ({
      name: command.name,
      description: command.description ?? "",
      invocation: command.name,
      source: "opencode",
      origin: "opencode",
      ...(command.name === "goal"
        ? { subcommands: GOAL_SUBCOMMANDS, inputHint: "objective" }
        : {}),
    }));
  },
  async discoverSkills(context: CommandContext): Promise<NativeCommandSkill[]> {
    const skills = await listOpenCodeSkills({ cwd: context.cwd });
    return skills.map((skill) => ({
      name: skill.name,
      description: skill.description,
      invocation: skill.id,
      path: skill.path,
      // Server paths may be Windows-style (`C:\repo\...`); a raw prefix
      // comparison would mark every project skill on Windows as "user".
      scope: isEqualOrInside(skill.path, context.cwd) ? "project" : "user",
      source: "opencode",
    }));
  },
};

const GOAL_SUBCOMMANDS = [
  { name: "pause", description: "Stop advancing the goal until resumed." },
  { name: "resume", description: "Pick the goal back up." },
  { name: "clear", description: "Drop the goal." },
];
