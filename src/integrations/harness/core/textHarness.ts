import type { HarnessId } from "../../../features/sessions/model/session";
import type { PrContent } from "../../../features/source-control/model/gitText";
import {
  generateHarnessCommitMessage,
  generateHarnessPrContent,
  getHarness,
  warmupHarnessText,
} from "./registry";

/**
 * Commit messages, pull request copy and branch names only need the commit
 * hook. `runTextPrompt` is a different capability (an isolated conversation
 * stream for side questions), so it is deliberately not required here.
 */
function canGenerateGitText(harness: HarnessId): boolean {
  const adapter = getHarness(harness);
  return adapter?.live === true && adapter.generateCommitMessage != null;
}

/** Pick the harness used for commit messages, PR and branch text. */
export function pickTextHarness(preferred?: HarnessId): HarnessId {
  if (preferred && canGenerateGitText(preferred)) return preferred;
  return canGenerateGitText("opencode") ? "opencode" : (preferred ?? "opencode");
}

export function warmupText(cwd: string, preferred?: HarnessId): Promise<void> {
  return warmupHarnessText(pickTextHarness(preferred), cwd);
}

export function generateCommitMessage(
  cwd: string,
  preferred?: HarnessId,
  signal?: AbortSignal,
  paths?: readonly string[],
): Promise<string> {
  return generateHarnessCommitMessage(pickTextHarness(preferred), cwd, signal, paths);
}

export function generatePrContent(
  cwd: string,
  preferred?: HarnessId,
): Promise<(PrContent & { base: string; head: string }) | null> {
  return generateHarnessPrContent(pickTextHarness(preferred), cwd);
}
