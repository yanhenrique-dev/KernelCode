import type { BuiltinSkill } from "../../skills/model/skills";
import {
  builtinCommand,
  consumeLeadingCommand,
  isStandaloneCommand,
} from "./commandSpec";

export const SESSION_FOLDER_COMMAND: BuiltinSkill = builtinCommand(
  "add-to-folder",
  "Place this session in an existing or new sidebar folder.",
);

/** Match the standalone composer command without consuming ordinary prompt text. */
export function isSessionFolderCommand(text: string): boolean {
  return isStandaloneCommand(text, "add-to-folder");
}

/** Remove the leading local command while preserving the user's actual prompt. */
export function consumeSessionFolderCommand(text: string): {
  text: string;
  matched: boolean;
} {
  const rest = consumeLeadingCommand(text, "add-to-folder");
  if (rest === null) return { text, matched: false };
  return { text: rest, matched: true };
}

export function runsSessionFolderCommandOnSpace(input: {
  text: string;
  selectionStart: number;
  selectionEnd: number;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): boolean {
  return (
    !input.altKey &&
    !input.ctrlKey &&
    !input.metaKey &&
    input.selectionStart === input.text.length &&
    input.selectionEnd === input.text.length &&
    /^\s*\/add-to-folder$/i.test(input.text)
  );
}
