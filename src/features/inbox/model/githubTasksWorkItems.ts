import {
  GITHUB_TASK_COMMANDS as C,
  githubTaskInvoke,
} from "./githubTasksBridge";
import { normalizeProjectPath } from "../../projects/model/recents";
import {
  currentInboxCacheGeneration,
  INBOX_ALL_LIMIT,
  repoByPath,
  repoPermissionByKey,
  repositoriesByPath,
  workItemByKey,
  workItemInflight,
} from "./githubTasksCache";
import { tr } from "./githubTasksFormat";
import type {
  GithubStatus,
  GithubTaskKind,
  GithubViewerPermission,
  GithubWorkItem,
  GithubWorkItemQuery,
} from "./githubTasksTypes";

export function githubStatus(): Promise<GithubStatus> {
  return githubTaskInvoke<GithubStatus>(C.status);
}

export async function githubRepo(cwd: string): Promise<string> {
  const key = normalizeProjectPath(cwd);
  const cached = repoByPath.get(key);
  if (cached !== undefined) return cached;
  const repositories = repositoriesByPath.get(key);
  if (repositories?.[0]) return repositories[0];
  const generation = currentInboxCacheGeneration();
  const repo = await githubTaskInvoke<string>(C.repo, { cwd });
  // A refresh clears the caches while discovery is in flight. A late answer
  // must not restore the repository the user just switched away from.
  if (generation === currentInboxCacheGeneration()) repoByPath.set(key, repo);
  return repo;
}

export async function githubRepositories(cwd: string): Promise<string[]> {
  const key = normalizeProjectPath(cwd);
  const cached = repositoriesByPath.get(key);
  if (cached) return cached;
  const generation = currentInboxCacheGeneration();
  const repositories = await githubTaskInvoke<string[]>(C.repositories, {
    cwd,
  });
  if (repositories.length === 0) {
    throw new Error(tr("inbox.list.repo_error"));
  }
  if (generation === currentInboxCacheGeneration()) {
    repositoriesByPath.set(key, repositories);
    repoByPath.set(key, repositories[0]);
  }
  return repositories;
}

function normalizeViewerPermission(value: string): GithubViewerPermission {
  const permission = value.trim().toUpperCase();
  return (
    permission === "ADMIN" ||
    permission === "MAINTAIN" ||
    permission === "WRITE" ||
    permission === "TRIAGE" ||
    permission === "READ"
      ? permission
      : "READ"
  );
}

/** The signed-in account's permission on one repository, cached per repo. */
export function githubRepoPermission(
  cwd: string,
  repo: string,
): Promise<GithubViewerPermission | null> {
  const key = repo.trim().toLowerCase();
  const cached = repoPermissionByKey.get(key);
  if (cached) return cached;
  const promise = githubTaskInvoke<string>(C.repoPermission, {
    cwd,
    repo,
  })
    .then((permission) => normalizeViewerPermission(permission))
    .catch(() => {
      // A missing/expired gh session is not a permission grant; retry next
      // time the detail opens instead of caching the failure forever.
      if (repoPermissionByKey.get(key) === promise) repoPermissionByKey.delete(key);
      return null;
    });
  repoPermissionByKey.set(key, promise);
  return promise;
}

/** Merging, closing and draft changes all need write access to the repo. */
export function githubCanWrite(
  permission: GithubViewerPermission | null | undefined,
): boolean {
  return (
    permission === "ADMIN" ||
    permission === "MAINTAIN" ||
    permission === "WRITE"
  );
}

export function listGithubWorkItems(
  cwd: string,
  repo: string,
  query: GithubWorkItemQuery,
): Promise<GithubWorkItem[]> {
  return githubTaskInvoke<GithubWorkItem[]>(C.workItems, {
    cwd,
    repo,
    kind: query.kind,
    assignedToMe: query.assignedToMe,
    state: query.state,
    search: query.search.trim(),
    limit: query.state === "all" ? INBOX_ALL_LIMIT : undefined,
  });
}

export function workItemLookupKey(
  repo: string,
  kind: GithubTaskKind,
  number: number,
): string {
  return `${repo.trim().toLowerCase()}:${kind}:${number}`;
}

export function peekGithubWorkItem(
  repo: string,
  kind: GithubTaskKind,
  number: number,
): GithubWorkItem | null {
  return workItemByKey.get(workItemLookupKey(repo, kind, number)) ?? null;
}

/** Fetch one exact item after targeted Inbox navigation misses its list cache. */
export function githubWorkItem(
  cwd: string,
  repo: string,
  kind: GithubTaskKind,
  number: number,
  options?: { force?: boolean },
): Promise<GithubWorkItem> {
  const key = workItemLookupKey(repo, kind, number);
  const cached = workItemByKey.get(key);
  if (cached && !options?.force) return Promise.resolve(cached);
  const pending = workItemInflight.get(key);
  if (pending) return pending;
  const generation = currentInboxCacheGeneration();
  const promise = githubTaskInvoke<GithubWorkItem>(C.workItem, {
    cwd,
    repo,
    kind,
    number,
  })
    .then((item) => {
      if (
        generation === currentInboxCacheGeneration() &&
        workItemInflight.get(key) === promise
      ) {
        workItemByKey.set(key, item);
      }
      return item;
    })
    .finally(() => {
      if (workItemInflight.get(key) === promise) workItemInflight.delete(key);
    });
  workItemInflight.set(key, promise);
  return promise;
}
