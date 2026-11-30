import { access, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { RemoteProvider } from "../src/features/connections/model/protocol";

const binaryNames: Record<RemoteProvider, string[]> = {
  opencode: ["opencode"],
};

const providerDirectories = (): string[] => {
  const home = homedir();
  return [
    ...new Set([
      ...(process.env.PATH ?? "").split(delimiter),
      join(home, ".local", "bin"),
      join(home, ".npm-global", "bin"),
      join(home, ".cargo", "bin"),
      join(home, "n", "bin"),
      join(home, ".bun", "bin"),
      join(home, ".opencode", "bin"),
      "/usr/local/bin",
      "/usr/bin",
      "/snap/bin",
    ]),
  ];
};

/** Resolve the provider executable without running it. */
export async function resolveProvider(
  provider: RemoteProvider,
): Promise<string> {
  for (const directory of providerDirectories()) {
    if (!directory) continue;
    for (const name of binaryNames[provider]) {
      const candidate = join(directory.replace(/^"|"$/g, ""), name);
      try {
        await access(candidate, constants.X_OK);
        if (!(await stat(candidate)).isFile()) continue;
        return candidate;
      } catch {
        /* try the next installed launcher */
      }
    }
  }
  throw new Error(
    `${provider} is not installed on this host or is missing from its PATH. Install its native CLI or standard npm package.`,
  );
}

/** npm's Windows .cmd wrappers cannot be spawned directly. Run their known
 * JavaScript entry points through the host's own Node runtime instead.
 */
export async function providerLaunch(
  command: string,
  args: string[],
): Promise<{ command: string; args: string[] }> {
  if (/\.(cjs|mjs|js)$/i.test(command))
    return { command: process.execPath, args: [command, ...args] };
  return { command, args };
}
