import { binName, tokenize } from "./shellIntentParse";

/**
 * Some shells expose a command through the argv used to launch them, for
 * example `/bin/zsh -lc "cat package.json"` or
 * `pwsh.exe -Command "Get-Content package.json"`. The launcher is transport
 * noise for this visual-only classifier; inspect the script it was given.
 */
export function unwrapShellCommand(command: string): string {
  let current = command.trim();
  for (let depth = 0; depth < 2; depth += 1) {
    const tokens = tokenize(current);
    if (!tokens || tokens.length < 3) break;
    const executableToken = tokens[0];
    const rawExecutable = current.slice(
      executableToken.start,
      executableToken.end,
    );
    const executableQuote = current[executableToken.start];
    const executable =
      (executableQuote === '"' || executableQuote === "'") &&
      rawExecutable[0] === rawExecutable[rawExecutable.length - 1]
        ? rawExecutable.slice(1, -1)
        : rawExecutable;
    const wrapper = SHELL_WRAPPERS.find(({ executables }) =>
      executables.has(binName(executable)),
    );
    if (!wrapper) break;
    let flagIndex = -1;
    for (let index = 1; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (
        "optionBoundary" in wrapper &&
        wrapper.optionBoundary.test(token.value)
      ) {
        break;
      }
      if (wrapper.commandFlag.test(token.value)) {
        flagIndex = index;
        break;
      }
    }
    if (flagIndex < 0) break;
    const commandToken = tokens[flagIndex + 1];
    if (!commandToken) break;
    const remainder = current.slice(commandToken.start).trim();
    const commandQuote = current[commandToken.start];
    const commandIsSoleQuotedToken =
      (commandQuote === '"' || commandQuote === "'") &&
      current[commandToken.end - 1] === commandQuote &&
      tokens.length === flagIndex + 2;
    const script =
      wrapper.consumeRemainder && !commandIsSoleQuotedToken
        ? remainder
        : commandToken.value.trim();
    if (!script || script === current) break;
    current = script;
  }
  return current;
}

const SHELL_WRAPPERS = [
  {
    executables: new Set(["sh", "bash", "zsh", "dash", "ksh"]),
    commandFlag: /^(?:--command|-[a-z]*c[a-z]*)$/i,
    consumeRemainder: false,
  },
  {
    executables: new Set(["powershell", "powershell.exe", "pwsh", "pwsh.exe"]),
    commandFlag: /^-(?:command|c)$/i,
    optionBoundary: /^-(?:file|f)$/i,
    consumeRemainder: true,
  },
  {
    executables: new Set(["cmd", "cmd.exe"]),
    commandFlag: /^\/c$/i,
    consumeRemainder: true,
  },
] as const;
