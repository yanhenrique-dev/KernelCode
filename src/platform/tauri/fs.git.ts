import { invoke } from "./fs.core";
import type {
  GitBranches,
  GitChangedFile,
  GitDiffIndex,
  GitDiffStats,
  GitFileDiff,
  GitFileDiffKind,
  GitFileLocation,
  GitHistory,
  GitPr,
  GitRangeContext,
  GitStagedContext,
} from "./fs.core";

export function gitDiffStats(cwd: string): Promise<GitDiffStats> {
  return readGit<GitDiffStats>("git_diff_stats", cwd);
}

const pendingGitReads = new Map<string, Promise<unknown>>();
let gitReadEpoch = 0;

/** Share concurrent reads, and never resolve with a pre-mutation snapshot. */
function readGit<T>(command: string, cwd: string): Promise<T> {
  const key = `${command}\0${cwd}`;
  const pending = pendingGitReads.get(key);
  if (pending) return pending as Promise<T>;
  const epoch = gitReadEpoch;
  const request = invoke<T>(command, { cwd })
    .then(
      (result) => (epoch === gitReadEpoch ? result : readGit<T>(command, cwd)),
      (error) => {
        if (epoch !== gitReadEpoch) return readGit<T>(command, cwd);
        throw error;
      },
    )
    .finally(() => {
      if (pendingGitReads.get(key) === request) pendingGitReads.delete(key);
    });
  pendingGitReads.set(key, request);
  return request;
}

export function gitDiffIndex(cwd: string): Promise<GitDiffIndex> {
  return readGit<GitDiffIndex>("git_diff_index", cwd);
}

/** File list and counts only, for diff content views that do not need sync data. */
export function gitDiffFiles(cwd: string): Promise<GitDiffIndex> {
  return readGit<GitDiffIndex>("git_diff_files", cwd);
}

export function gitFileDiff(
  cwd: string,
  relative: string,
  kind: GitFileDiffKind = "unstaged",
): Promise<GitFileDiff> {
  return invoke<GitFileDiff>("git_file_diff", {
    cwd,
    relative,
    staged: kind === "staged",
  });
}

export function gitHistory(cwd: string, limit = 200): Promise<GitHistory> {
  return invoke<GitHistory>("git_history", { cwd, limit });
}

export function gitCommitFiles(
  cwd: string,
  sha: string,
): Promise<GitChangedFile[]> {
  return invoke<GitChangedFile[]>("git_commit_files", { cwd, sha });
}

export function gitCommitFileDiff(
  cwd: string,
  sha: string,
  relative: string,
): Promise<GitFileDiff> {
  return invoke<GitFileDiff>("git_commit_file_diff", { cwd, sha, relative });
}

export function gitStageContents(
  cwd: string,
  relative: string,
  contents: string,
): Promise<void> {
  return invoke("git_stage_contents", { cwd, relative, contents });
}

export function gitStageFile(cwd: string, relative: string): Promise<void> {
  return invoke("git_stage_file", { cwd, relative });
}

export function gitUnstageFile(cwd: string, relative: string): Promise<void> {
  return invoke("git_unstage_file", { cwd, relative });
}

export function gitDiscardFile(cwd: string, relative: string): Promise<void> {
  return invoke("git_discard_file", { cwd, relative });
}

export function gitDiscardAll(cwd: string): Promise<void> {
  return invoke("git_discard_all", { cwd });
}

export function gitStageAll(cwd: string): Promise<void> {
  return invoke("git_stage_all", { cwd });
}

export function gitUnstageAll(cwd: string): Promise<void> {
  return invoke("git_unstage_all", { cwd });
}

/** Each path's repository root and repo-relative path, or null outside git. */
export function gitLocateFiles(
  paths: string[],
): Promise<(GitFileLocation | null)[]> {
  return invoke<(GitFileLocation | null)[]>("git_locate_files", { paths });
}

/** Commit the index, or only `paths` (staging them first) when given. */
export function gitCommit(
  cwd: string,
  message: string,
  amend = false,
  paths?: string[],
): Promise<void> {
  return invoke("git_commit", {
    cwd,
    message,
    amend,
    ...(paths === undefined ? {} : { paths }),
  });
}

export function gitHeadMessage(cwd: string): Promise<string> {
  return invoke<string>("git_head_message", { cwd });
}

export function gitStagedContext(
  cwd: string,
  paths?: readonly string[],
): Promise<GitStagedContext> {
  return invoke<GitStagedContext>("git_staged_context", {
    cwd,
    ...(paths === undefined ? {} : { paths }),
  });
}

export function gitPush(cwd: string): Promise<void> {
  return invoke("git_push", { cwd });
}

export function gitPull(cwd: string): Promise<void> {
  return invoke("git_pull", { cwd });
}

export function gitSync(cwd: string): Promise<void> {
  return invoke("git_sync", { cwd });
}

export function gitRangeContext(cwd: string): Promise<GitRangeContext> {
  return invoke<GitRangeContext>("git_range_context", { cwd });
}

export function gitPrStatus(cwd: string): Promise<GitPr | null> {
  return invoke<GitPr | null>("git_pr_status", { cwd });
}

export function gitPrCreate(
  cwd: string,
  title: string,
  body: string,
  base: string,
  head: string,
): Promise<string> {
  return invoke<string>("git_pr_create", { cwd, title, body, base, head });
}

export function gitBranches(cwd: string): Promise<GitBranches> {
  return invoke<GitBranches>("git_branches", { cwd });
}

export function gitCheckout(
  cwd: string,
  name: string,
  remote?: string | null,
): Promise<string> {
  return invoke<string>("git_checkout", { cwd, name, remote: remote ?? null });
}

export function gitCreateBranch(cwd: string, name: string): Promise<string> {
  return invoke<string>("git_create_branch", { cwd, name });
}

export function gitStash(cwd: string, message?: string): Promise<void> {
  return invoke("git_stash", { cwd, message: message ?? null });
}

/** Git refused a checkout because the working tree would be overwritten. */
export function isCheckoutBlockedByChanges(message: string): boolean {
  const text = message.toLowerCase();
  return (
    text.includes("would be overwritten") ||
    text.includes("commit your changes or stash") ||
    text.includes("please move or remove them before")
  );
}

const GIT_CHANGED = "kernelcode-git-changed";

/** Tell git UIs (diff pane, branch picker) to reload after a local git mutation. */
export function notifyGitChanged({ invalidatePending = true } = {}): void {
  // Publishing an already-read index is not a mutation. All actual mutations
  // invalidate both new readers and original callers still awaiting old data.
  if (invalidatePending) {
    gitReadEpoch++;
    pendingGitReads.clear();
  }
  window.dispatchEvent(new Event(GIT_CHANGED));
}

export function subscribeGitChanged(listener: () => void): () => void {
  window.addEventListener(GIT_CHANGED, listener);
  return () => window.removeEventListener(GIT_CHANGED, listener);
}
