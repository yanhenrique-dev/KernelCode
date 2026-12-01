import {
  GITHUB_TASK_COMMANDS as C,
  githubTaskInvoke,
} from "./githubTasksBridge";
import { recordInboxSelfActivity } from "./inboxSelfActivity";
import {
  currentInboxCacheGeneration,
  detailsByKey,
  detailsInflight,
  fetchedAt,
  freshEnough,
  threadByKey,
  threadInflight,
} from "./githubTasksCache";
import { workItemLookupKey } from "./githubTasksWorkItems";
import type {
  GithubTaskKind,
  GithubWorkItemDetails,
  GithubWorkItemThread,
} from "./githubTasksTypes";

export function detailsCacheKey(
  repo: string,
  kind: GithubTaskKind,
  number: number,
): string {
  return workItemLookupKey(repo, kind, number);
}

export function peekGithubWorkItemDetails(
  repo: string,
  kind: GithubTaskKind,
  number: number,
): GithubWorkItemDetails | null {
  return detailsByKey.get(detailsCacheKey(repo, kind, number)) ?? null;
}

export async function githubWorkItemDetails(
  cwd: string,
  repo: string,
  kind: GithubTaskKind,
  number: number,
  options?: { maxAgeMs?: number },
): Promise<GithubWorkItemDetails> {
  const key = detailsCacheKey(repo, kind, number);
  const cached = detailsByKey.get(key);
  if (cached && freshEnough(`details:${key}`, options?.maxAgeMs)) {
    return cached;
  }
  const pending = detailsInflight.get(key);
  if (pending) return pending;
  const generation = currentInboxCacheGeneration();
  const promise = githubTaskInvoke<GithubWorkItemDetails>(
    C.workItemDetails,
    { cwd, repo, kind, number },
  )
    .then((details) => {
      if (
        generation === currentInboxCacheGeneration() &&
        detailsInflight.get(key) === promise
      ) {
        detailsByKey.set(key, details);
        fetchedAt.set(`details:${key}`, Date.now());
      }
      return details;
    })
    .finally(() => {
      if (detailsInflight.get(key) === promise) detailsInflight.delete(key);
    });
  detailsInflight.set(key, promise);
  return promise;
}

export function peekGithubWorkItemThread(
  repo: string,
  kind: GithubTaskKind,
  number: number,
): GithubWorkItemThread | null {
  return threadByKey.get(detailsCacheKey(repo, kind, number)) ?? null;
}

export async function githubWorkItemThread(
  cwd: string,
  repo: string,
  kind: GithubTaskKind,
  number: number,
  options?: { force?: boolean; maxAgeMs?: number },
): Promise<GithubWorkItemThread> {
  const key = detailsCacheKey(repo, kind, number);
  if (options?.force) {
    threadByKey.delete(key);
    threadInflight.delete(key);
  }
  const cached = threadByKey.get(key);
  if (cached && freshEnough(`thread:${key}`, options?.maxAgeMs)) {
    return cached;
  }
  const pending = threadInflight.get(key);
  if (pending) return pending;
  const generation = currentInboxCacheGeneration();
  const promise = githubTaskInvoke<GithubWorkItemThread>(C.workItemThread, {
    cwd,
    repo,
    kind,
    number,
  })
    .then((thread) => {
      if (
        generation === currentInboxCacheGeneration() &&
        threadInflight.get(key) === promise
      ) {
        threadByKey.set(key, thread);
        fetchedAt.set(`thread:${key}`, Date.now());
      }
      return thread;
    })
    .finally(() => {
      if (threadInflight.get(key) === promise) threadInflight.delete(key);
    });
  threadInflight.set(key, promise);
  return promise;
}

export async function githubWorkItemComment(
  cwd: string,
  repo: string,
  kind: GithubTaskKind,
  number: number,
  body: string,
  options?: { inReplyTo?: string },
): Promise<string> {
  const url = await githubTaskInvoke<string>(C.workItemComment, {
    cwd,
    repo,
    kind,
    number,
    body: body.trim(),
    inReplyTo: options?.inReplyTo?.trim() ?? "",
  });
  const key = detailsCacheKey(repo, kind, number);
  threadByKey.delete(key);
  threadInflight.delete(key);
  recordInboxSelfActivity({ provider: "github", kind, number, repo });
  return url;
}
