import { invoke } from "../../../platform/tauri/invoke";

/**
 * The GitHub task commands and their transport, in one place. `githubTasks.ts`
 * holds the caches and folding logic and has many importers; keeping the
 * bridge behind this port means none of them depend on the Tauri layer and a
 * transport change lands in a single file.
 */
export const GITHUB_TASK_COMMANDS = {
  status: "git_github_status",
  repo: "git_github_repo",
  repositories: "git_github_repositories",
  repoPermission: "git_github_repo_permission",
  workItems: "git_github_work_items",
  workItem: "git_github_work_item",
  workItemDetails: "git_github_work_item_details",
  workItemThread: "git_github_work_item_thread",
  workItemComment: "git_github_work_item_comment",
  prAction: "git_github_pr_action",
  prDiff: "git_github_pr_diff",
} as const;

export type GithubTaskCommand =
  (typeof GITHUB_TASK_COMMANDS)[keyof typeof GITHUB_TASK_COMMANDS];

export function githubTaskInvoke<T>(
  command: GithubTaskCommand,
  args?: Record<string, unknown>,
): Promise<T> {
  return invoke<T>(command, args);
}
