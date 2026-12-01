import { confirmAction, showError } from "../../../shared/lib/dialogs";
import { gitRangeContext } from "./gitPanelPlatform";

export function confirmNative(
  message: string,
  okLabel?: string,
): Promise<boolean> {
  return confirmAction(message, okLabel ? { okLabel } : {});
}

export function reportGitError(error: unknown) {
  void showError(error);
}

export async function remotePrContent(cwd: string) {
  const range = await gitRangeContext(cwd);
  const commits = range.commitSummary.trim();
  const firstCommit = commits
    .split(/\r?\n/, 1)[0]
    ?.replace(/^[0-9a-f]+\s+/i, "")
    .trim();
  const title = firstCommit || `Changes on ${range.head}`;
  const body = [
    commits && `## Commits\n\n${commits}`,
    range.diffSummary.trim() && `## Changes\n\n${range.diffSummary.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { title, body: body || title, base: range.base, head: range.head };
}
