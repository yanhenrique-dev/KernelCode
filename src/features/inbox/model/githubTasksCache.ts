import { clearKnownInboxItems } from "./inboxSeenStore";
import { clearJiraCache } from "./jira";
import { clearLinearCache } from "./linear";
import { clearGitlabCache } from "./gitlab";
import { clearAzureDevOpsCache } from "./azureDevOps";
import { normalizeProjectPath } from "../../projects/model/recents";
import { uniqueInboxProjects } from "./githubTasksInbox";
import type {
  GithubPrDiff,
  GithubViewerPermission,
  GithubWorkItem,
  GithubWorkItemDetails,
  GithubWorkItemThread,
  InboxListResult,
  InboxQuery,
} from "./githubTasksTypes";

const INBOX_CACHE_FRESH_MS = 2 * 60_000;

/** Closed history competes for the same slots, so an unfiltered fetch needs the wider page. */
export const INBOX_ALL_LIMIT = 100;

export type InboxListCache = InboxListResult & {
  key: string;
  fetchedAt: number;
};

let inboxListCache: InboxListCache | null = null;
let inboxCacheGeneration = 0;
export const inboxListInflight = new Map<string, Promise<InboxListResult>>();
const inboxListListeners = new Set<
  (key: string, result: InboxListResult) => void
>();

export const repoByPath = new Map<string, string>();
export const repositoriesByPath = new Map<string, string[]>();
/** Viewer permission by `owner/repo`, shared by every open PR detail. */
export const repoPermissionByKey = new Map<
  string,
  Promise<GithubViewerPermission | null>
>();
export const workItemByKey = new Map<string, GithubWorkItem>();
export const workItemInflight = new Map<string, Promise<GithubWorkItem>>();
export const detailsByKey = new Map<string, GithubWorkItemDetails>();
export const detailsInflight = new Map<string, Promise<GithubWorkItemDetails>>();
export const threadByKey = new Map<string, GithubWorkItemThread>();
export const threadInflight = new Map<string, Promise<GithubWorkItemThread>>();
export const prDiffByKey = new Map<string, GithubPrDiff>();
export const prDiffInflight = new Map<string, Promise<GithubPrDiff>>();
/** When each details, thread and diff entry last arrived, by cache map key. */
export const fetchedAt = new Map<string, number>();

/** Work item views can reuse anything fetched this recently instead of refetching. */
export const GITHUB_WORK_ITEM_FRESH_MS = 30_000;

export function freshEnough(
  key: string,
  maxAgeMs: number | undefined,
): boolean {
  if (maxAgeMs == null) return false;
  const at = fetchedAt.get(key);
  return at != null && Date.now() - at < maxAgeMs;
}

/** Snapshot of the cache epoch, used to drop answers that lost a race with clear. */
export function currentInboxCacheGeneration(): number {
  return inboxCacheGeneration;
}

export function readInboxListCache(): InboxListCache | null {
  return inboxListCache;
}

export function writeInboxListCache(cache: InboxListCache | null): void {
  inboxListCache = cache;
}

/** Inbox views follow the shared cache, so a background poll reaches the open list. */
export function subscribeInboxList(
  listener: (key: string, result: InboxListResult) => void,
): () => void {
  inboxListListeners.add(listener);
  return () => {
    inboxListListeners.delete(listener);
  };
}

export function publishInboxList(key: string, result: InboxListResult): void {
  for (const listener of [...inboxListListeners]) listener(key, result);
}

export function clearInboxCache() {
  inboxCacheGeneration += 1;
  clearJiraCache();
  clearLinearCache();
  clearKnownInboxItems();
  inboxListCache = null;
  inboxListInflight.clear();
  repoByPath.clear();
  repositoriesByPath.clear();
  repoPermissionByKey.clear();
  workItemByKey.clear();
  workItemInflight.clear();
  detailsByKey.clear();
  detailsInflight.clear();
  fetchedAt.clear();
  threadByKey.clear();
  threadInflight.clear();
  prDiffByKey.clear();
  prDiffInflight.clear();
  clearGitlabCache();
  clearAzureDevOpsCache();
}

export function inboxListCacheKey(
  projects: readonly { path: string }[],
  query: InboxQuery,
): string {
  const paths = uniqueInboxProjects(projects)
    .map((project) => normalizeProjectPath(project.path))
    .sort()
    .join("|");
  const teams = [...(query.linearHiddenTeamIds ?? [])].sort().join(",");
  const jiraProjects = [...(query.jiraHiddenProjectIds ?? [])].sort().join(",");
  return `${query.assignedToMe ? 1 : 0}:${query.state}:${paths}:${teams}:${jiraProjects}`;
}

export function peekInboxList(
  projects: readonly { path: string }[],
  query: InboxQuery,
): InboxListResult | null {
  const key = inboxListCacheKey(projects, query);
  if (inboxListCache?.key !== key) return null;
  return { items: inboxListCache.items, errors: inboxListCache.errors };
}

export function inboxListIsFresh(
  projects: readonly { path: string }[],
  query: InboxQuery,
  now = Date.now(),
): boolean {
  const key = inboxListCacheKey(projects, query);
  return (
    inboxListCache?.key === key &&
    now - inboxListCache.fetchedAt < INBOX_CACHE_FRESH_MS
  );
}
