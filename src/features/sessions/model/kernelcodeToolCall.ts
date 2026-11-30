import {
  t as enT,
  type LocaleKey,
  type Translate,
} from "../../../shared/lib/locale";
import type { Block } from "./session";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export type KernelCodeToolCall = {
  action: string;
  label: string;
  command: string;
};

const ACTION_LABELS: Record<string, LocaleKey> = {
  "models.list": "tool.call.models_list",
  "sessions.list": "tool.call.sessions_list",
  "sessions.read": "tool.call.sessions_read",
  "sessions.send": "tool.call.sessions_send",
  "sessions.draft": "tool.call.sessions_draft",
  "sessions.start": "tool.call.sessions_start",
  "sessions.stop": "tool.call.sessions_stop",
  "sessions.archive": "tool.call.sessions_archive",
  "sessions.delete": "tool.call.sessions_delete",
  "folders.list": "tool.call.folders_list",
  "folders.move": "tool.call.folders_move",
  "notes.list": "tool.call.notes_list",
  "notes.read": "tool.call.notes_read",
  "notes.write": "tool.call.notes_write",
  "artifacts.list": "tool.call.artifacts_list",
  "artifacts.read": "tool.call.artifacts_read",
  "artifacts.write": "tool.call.artifacts_write",
};

/** Conservatively parse one shell invocation; compound commands use the shell row. */
function shellWords(command: string): string[] | undefined {
  const words: string[] = [];
  let word = "";
  let started = false;
  let quote: "'" | '"' | null = null;
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];
    if (quote === "'") {
      if (char === "'") quote = null;
      else word += char;
      continue;
    }
    if (char === "'" && !quote) {
      quote = "'";
      started = true;
      continue;
    }
    if (char === '"') {
      quote = quote === '"' ? null : '"';
      started = true;
      continue;
    }
    if (char === "\\") {
      const next = command[index + 1];
      if (!next) return undefined;
      // Preserve ordinary path separators, including quoted Windows paths.
      if (
        (quote === '"' && !/[\\"$`]/.test(next)) ||
        (!quote && !/[\s'"\\;&|<>()[\]{}$`#]/.test(next))
      ) {
        word += char;
      } else {
        word += next;
        index += 1;
      }
      started = true;
      continue;
    }
    if (char === "$" || char === "`") return undefined;
    if (!quote && /[\r\n;&|<>()[\]{}#]/.test(char)) return undefined;
    if (!quote && /\s/.test(char)) {
      if (started) words.push(word);
      word = "";
      started = false;
      continue;
    }
    word += char;
    started = true;
  }
  if (quote) return undefined;
  if (started) words.push(word);
  return words;
}

/** Recognize the actual app CLI command, not a mention of it in prose/output. */
export function kernelcodeToolCall(
  block: Block,
  tr: Translate = enTranslate,
): KernelCodeToolCall | undefined {
  if (block.role !== "tool" && block.role !== "approval") return undefined;
  // A shell preview retains the original command when the display title was
  // simplified. Never accept a shorter title in place of that command.
  const candidate =
    (block.tool?.preview?.kind === "shell"
      ? block.tool.preview.title
      : undefined) ??
    block.tool?.title ??
    block.text;
  const command = candidate?.trim().replace(/^Run(?:ning)?\s+command:\s*/i, "");
  if (!command) return undefined;
  const words = shellWords(command);
  if (!words || !/(?:^|[/\\])kernelcode(?:\.exe)?$/i.test(words[0] ?? ""))
    return undefined;
  if (words[1] !== "app") return undefined;
  const action = words[2] ?? "--help";
  if (action === "--help" || action === "help" || action === "-h") {
    return words.length > 3
      ? undefined
      : {
          action: "--help",
          label: tr("work.view_cli_commands"),
          command,
        };
  }
  if (!Object.prototype.hasOwnProperty.call(ACTION_LABELS, action))
    return undefined;
  for (let index = 3; index < words.length; index += 2) {
    if (
      !["--json", "--input", "--request-id"].includes(words[index]) ||
      !words[index + 1]
    )
      return undefined;
  }
  return { action, label: tr(ACTION_LABELS[action]), command };
}

/** A group of only KernelCode calls can be named for the app, not the shell. */
export function kernelcodeWorkSummary(
  steps: Block[],
  live: boolean,
  tr: Translate = enTranslate,
): string | undefined {
  if (steps.some((block) => block.interjection || block.role === "system")) {
    return undefined;
  }
  const calls = steps.filter(
    (block) => block.role === "tool" || block.role === "approval",
  );
  if (calls.length === 0 || calls.some((block) => !kernelcodeToolCall(block, tr))) {
    return undefined;
  }
  return live ? tr("work.kernelcode_live") : tr("work.kernelcode_past");
}
