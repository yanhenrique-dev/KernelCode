/**
 * Lexical and argument parsing for the visual shell classifier: splits a
 * command into chains and pipes, tokenises each stage, scans for unsafe
 * constructs and write redirects, and normalises argv paths and binaries.
 */

/** Top-level separators between commands (`&&`, `;`, newlines). */
export function chainSep(text: string, i: number): number {
  if (text.startsWith("&&", i) || text.startsWith("||", i)) return 2;
  if (text.startsWith("\r\n", i)) return 2;
  if (text[i] === "\n" || text[i] === "\r") return 1;
  if (text[i] === ";") return 1;
  return 0;
}

/** A single pipe, but not the first half of `||`. */
export function pipeSep(text: string, i: number): number {
  if (text[i] === "|" && text[i + 1] !== "|") return 1;
  return 0;
}

export function splitTopLevel(
  command: string,
  sepAt: (text: string, i: number) => number,
): string[] {
  const parts: string[] = [];
  let start = 0;
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < command.length; i += 1) {
    const c = command[i];
    if (quote) {
      if (quote === '"' && c === "\\" && i + 1 < command.length) {
        i += 1;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      continue;
    }
    if (c === "\\" && i + 1 < command.length) {
      i += 1;
      continue;
    }
    const len = sepAt(command, i);
    if (len > 0) {
      const part = command.slice(start, i).trim();
      if (part) parts.push(part);
      i += len - 1;
      start = i + 1;
    }
  }
  const tail = command.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export type ShellToken = {
  value: string;
  start: number;
  end: number;
};

export function tokenize(stage: string): ShellToken[] | null {
  const tokens: ShellToken[] = [];
  let i = 0;
  while (i < stage.length) {
    // Treat redirects (`2>&1`) as separators so `&` cannot stall the scan.
    while (i < stage.length && /[ \t|&;<>()]/.test(stage[i])) i += 1;
    if (i >= stage.length) break;
    if (stage[i] === "#") break;
    const start = i;
    let token = "";
    while (i < stage.length && !/[ \t|&;<>()]/.test(stage[i])) {
      const c = stage[i];
      if (c === "'") {
        const end = stage.indexOf("'", i + 1);
        if (end < 0) return null;
        token += stage.slice(i + 1, end);
        i = end + 1;
        continue;
      }
      if (c === '"') {
        i += 1;
        while (i < stage.length && stage[i] !== '"') {
          if (stage[i] === "\\" && i + 1 < stage.length) {
            token += stage[i + 1];
            i += 2;
            continue;
          }
          token += stage[i];
          i += 1;
        }
        if (i >= stage.length) return null;
        i += 1;
        continue;
      }
      if (c === "\\" && i + 1 < stage.length) {
        token += stage[i + 1];
        i += 2;
        continue;
      }
      token += c;
      i += 1;
    }
    if (token) {
      tokens.push({
        value: token,
        start,
        end: i,
      });
    }
    if (i <= start) i += 1;
  }
  return tokens;
}

export function looksUnsafe(command: string): boolean {
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < command.length; i += 1) {
    const c = command[i];
    if (quote) {
      if (quote === '"' && c === "\\" && i + 1 < command.length) {
        i += 1;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      continue;
    }
    if (c === "\\" && i + 1 < command.length) {
      i += 1;
      continue;
    }
    if (c === "`") return true;
    if (c === "$" && (command[i + 1] === "(" || command[i + 1] === "{")) {
      return true;
    }
  }
  return quote != null;
}

export function extractWriteRedirect(
  command: string,
): { path: string; append: boolean } | undefined {
  let quote: "'" | '"' | null = null;
  let found: { path: string; append: boolean } | undefined;
  for (let i = 0; i < command.length; i += 1) {
    const c = command[i];
    if (quote) {
      if (quote === '"' && c === "\\" && i + 1 < command.length) {
        i += 1;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      continue;
    }
    if (c === "\\" && i + 1 < command.length) {
      i += 1;
      continue;
    }
    if (c !== ">") continue;
    let append = false;
    let j = i + 1;
    if (command[j] === ">") {
      append = true;
      j += 1;
    }
    while (command[j] === " " || command[j] === "\t") j += 1;
    if (command[j] === "&") continue;
    const target = readUnquotedToken(command, j);
    if (target === "/dev/null" || target === "-") continue;
    const path = tidyPath(target);
    if (path) found = { path, append };
    i = Math.max(i, j + Math.max(target.length, 1) - 1);
  }
  return found;
}

function readUnquotedToken(text: string, start: number): string {
  let i = start;
  while (i < text.length && !/[\s|&;<>]/.test(text[i])) i += 1;
  return text.slice(start, i);
}

export function positionalArgs(
  argv: string[],
  valueFlags: Set<string>,
): string[] {
  const out: string[] = [];
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      out.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("-") && arg !== "-") {
      if (valueFlags.has(arg)) i += 1;
      continue;
    }
    out.push(arg);
  }
  return out;
}

export function lastFile(files: string[]): string | undefined {
  for (let i = files.length - 1; i >= 0; i -= 1) {
    const path = tidyPath(files[i]);
    if (path) return path;
  }
  return undefined;
}

export function lastSourceFile(args: string[]): string | undefined {
  for (let i = args.length - 1; i >= 0; i -= 1) {
    const arg = args[i];
    if (!arg || arg === "-" || (arg.startsWith("-") && arg !== "-")) continue;
    if (isSedScript(arg)) continue;
    const path = tidyPath(arg);
    if (path) return path;
  }
  return undefined;
}

export function isSedScript(value: string): boolean {
  return /^\d+(,\d+)?[spd]$/.test(value) || /^s([^A-Za-z0-9]).+\1/.test(value);
}

export function tidyPath(value: string | undefined): string | undefined {
  if (
    !value ||
    value === "-" ||
    value === "/dev/stdin" ||
    value === "/dev/stdout"
  ) {
    return undefined;
  }
  if (value.includes(">") || value.includes("<")) return undefined;
  const trimmed = value.replace(/\\/g, "/").replace(/\/+$/, "");
  if (
    !trimmed ||
    trimmed === "." ||
    trimmed === "./" ||
    trimmed === "/dev/null"
  ) {
    return undefined;
  }
  if (/^\d+$/.test(trimmed)) return undefined;
  return trimmed;
}

export function binName(token: string): string {
  const base = token.replace(/\\/g, "/").split("/").pop() ?? token;
  return base.toLowerCase();
}

export function isSedInPlace(arg: string): boolean {
  return (
    arg === "--in-place" ||
    arg === "-i" ||
    arg.startsWith("-i") ||
    arg.startsWith("--in-place=")
  );
}

export function sedStartLine(script: string | undefined): number | undefined {
  const match = script?.match(/^(\d+)(?:,\d+)?p$/);
  if (!match) return undefined;
  const line = Number(match[1]);
  return line > 0 ? line : undefined;
}
