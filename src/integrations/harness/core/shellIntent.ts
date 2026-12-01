/**
 * Visual-only: turn a bash argv into Read / Find / List when the intent is
 * obvious.
 *
 * Public facade for the shell-intent classifier. The lexer, argument
 * normalisation, per-binary classifiers and shell-wrapper unwrapping live in
 * the sibling `shellIntent*` modules; importers keep using this module.
 */
import { classifyArgv } from "./shellIntentClassify";
import {
  chainSep,
  extractWriteRedirect,
  looksUnsafe,
  pipeSep,
  splitTopLevel,
  tokenize,
} from "./shellIntentParse";
import { unwrapShellCommand } from "./shellIntentShells";
import type { ShellIntent } from "./shellIntentTypes";

export type { ShellIntent } from "./shellIntentTypes";
export { unwrapShellCommand };

/** Long scripts stay as the command. This runs on every transcript row. */
const MAX_COMMAND_CHARS = 2000;

const READABLE_BIN =
  /\b(?:cat|bat|batcat|nl|less|more|tac|head|tail|sed|grep|egrep|fgrep|rgrep|rg|ag|ack|find|ls|tree|tee)\b/;

/**
 * Best-effort label for a shell command. Returns undefined when the command
 * should stay as typed (git, npm, scripts, mixed opaque work).
 */
export function inferShellIntent(command: string): ShellIntent | undefined {
  const text = unwrapShellCommand(command);
  if (!text || text.length > MAX_COMMAND_CHARS) return undefined;
  if (/^(Read|Find|List|Edit|Write)\s+\S/.test(text)) return undefined;
  if (looksUnsafe(text)) return undefined;
  const write = extractWriteRedirect(text);
  if (!READABLE_BIN.test(text) && !write) return undefined;

  const intents: ShellIntent[] = [];
  for (const chain of splitTopLevel(text, chainSep)) {
    const stages = splitTopLevel(chain, pipeSep);
    let pipeIntent: ShellIntent | undefined;
    for (const stage of stages) {
      const tokens = tokenize(stage);
      if (!tokens || tokens.length === 0) return undefined;
      const argv = tokens.map(({ value }) => value);
      const classified = classifyArgv(argv);
      if (classified === "opaque") return undefined;
      if (classified === "noise") continue;
      pipeIntent = classified;
    }
    if (pipeIntent) intents.push(pipeIntent);
  }

  if (write?.path) {
    return { verb: write.append ? "Edit" : "Write", path: write.path };
  }
  if (intents.length === 0) return undefined;
  const ranked = [...intents].reverse();
  return (
    ranked.find((item) => item.verb === "Edit" || item.verb === "Write") ??
    ranked.find((item) => item.verb === "Read" || item.verb === "Find") ??
    ranked[0]
  );
}

export function formatShellIntent(
  intent: ShellIntent,
  path?: string,
  query?: string,
): string | undefined {
  if (intent.verb === "Find") {
    const q = query || intent.query;
    return q ? `Find ${q}` : undefined;
  }
  const target = path || intent.path;
  if (!target) return undefined;
  return `${intent.verb} ${target}`;
}

/** Re-apply a stored Read/Find/List/Edit title when the row already went through ingest. */
export function rewriteReadableTitle(
  title: string,
  path?: string,
  query?: string,
): string | undefined {
  const match = title.match(/^(Read|Find|List|Edit|Write)\s+(.+)$/i);
  if (!match) return undefined;
  const verb =
    match[1].slice(0, 1).toUpperCase() + match[1].slice(1).toLowerCase();
  if (verb === "Find") return `Find ${query || match[2]}`;
  return `${verb} ${path || match[2]}`;
}
