import type { HarnessId } from "../../../features/sessions/model/session";

/** Provider-owned commands share a picker, but execute inside their harness. */
export type NativeCommand = {
  name: string;
  description: string;
  invocation: string;
  source: HarnessId;
  origin?: string;
  aliases?: string[];
  inputHint?: string;
  subcommands?: Array<{ name: string; description?: string; usage?: string }>;
};

/** A skill the provider loaded, beyond the command list it publishes. */
export type NativeCommandSkill = {
  name: string;
  description: string;
  /** The token the prompt uses, such as the skill id. */
  invocation: string;
  path: string;
  scope: "project" | "user";
  source: "opencode" | "claude" | "agents" | "kernelcode";
};

export type CommandContext = { cwd: string; sessionId?: string };

export type NativeCommandProvider = {
  discover(context: CommandContext): Promise<NativeCommand[]>;
  /** Skills the provider loaded; the command list does not include them. */
  discoverSkills?(context: CommandContext): Promise<NativeCommandSkill[]>;
  subscribe?(
    context: CommandContext,
    onCommands: (commands: NativeCommand[]) => void,
  ): () => void;
  /** Full command runtimes own slash arguments, including @file-like text. */
  rawSlashCommands?: boolean;
};

const RESERVED_COMMANDS = new Set(["plan", "compact", "add-to-folder"]);

export function nativeCommandInvocation(
  harness: HarnessId,
  name: string,
): string {
  return RESERVED_COMMANDS.has(name) ? `${harness}:${name}` : name;
}

/** Only our reserved-command escape is rewritten; custom names remain exact. */
export function nativeCommandPrompt(harness: HarnessId, text: string): string {
  return text.replace(
    /^(\s*)\/([^\s]+)/,
    (whole, space: string, name: string) => {
      const prefix = `${harness}:`;
      return name.startsWith(prefix) &&
        RESERVED_COMMANDS.has(name.slice(prefix.length))
        ? `${space}/${name.slice(prefix.length)}`
        : whole;
    },
  );
}

/** Split `/name arguments` into the provider command and its text. */
export function splitNativeCommand(
  text: string,
): { name: string; text: string } | null {
  const match = /^\s*\/([^\s]+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!match) return null;
  return { name: match[1], text: (match[2] ?? "").trim() };
}
