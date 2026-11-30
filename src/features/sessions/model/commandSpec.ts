import type { BuiltinSkill } from "../../skills/model/skills";

/**
 * Every composer command shipped by the app is a KernelCode builtin. Owning the
 * shape here keeps a new command from drifting to a different scope or source
 * by copying a neighbouring command file.
 */
export function builtinCommand(
  name: string,
  description: string,
): BuiltinSkill {
  return {
    kind: "builtin",
    name,
    invocation: name,
    description,
    scope: "builtin",
    source: "kernelcode",
  };
}

function escapeName(name: string): string {
  // Command names are slugs today; escape defensively so adding one with a
  // regex character cannot silently widen what the composer consumes.
  return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Text left after a leading `/name`, or null when the text does not start with it. */
export function consumeLeadingCommand(text: string, name: string): string | null {
  const match = text.match(
    new RegExp(`^\\s*\\/${escapeName(name)}(?=\\s|$)\\s*`, "i"),
  );
  return match ? text.slice(match[0].length) : null;
}

/** True when the whole composer text is just `/name`. */
export function isStandaloneCommand(text: string, name: string): boolean {
  return new RegExp(`^\\s*\\/${escapeName(name)}\\s*$`, "i").test(text);
}
