import {
  GITHUB_TASK_COMMANDS as C,
  githubTaskInvoke,
} from "./githubTasksBridge";
import { recordInboxSelfActivity } from "./inboxSelfActivity";
import {
  currentInboxCacheGeneration,
  fetchedAt,
  freshEnough,
  prDiffByKey,
  prDiffInflight,
  readInboxListCache,
  workItemByKey,
  writeInboxListCache,
} from "./githubTasksCache";
import { workItemLookupKey } from "./githubTasksWorkItems";
import type {
  GithubPrAction,
  GithubPrDiff,
  GithubWorkItem,
} from "./githubTasksTypes";

/** Run a state-changing pull request action and return GitHub's fresh PR state. */
export async function githubPrAction(
  cwd: string,
  repo: string,
  number: number,
  action: GithubPrAction,
): Promise<GithubWorkItem> {
  const generation = currentInboxCacheGeneration();
  const item = await githubTaskInvoke<GithubWorkItem>(C.prAction, {
    cwd,
    repo,
    number,
    action,
  });
  const key = workItemLookupKey(repo, "pr", number);
  // A refresh during the action invalidates the snapshot this response was
  // meant for; the caller still gets the fresh PR state from GitHub.
  if (generation === currentInboxCacheGeneration()) {
    workItemByKey.set(key, item);
    const cache = readInboxListCache();
    if (cache) {
      writeInboxListCache({
        ...cache,
        items: cache.items.map((cached) =>
          cached.provider === "github" &&
          cached.kind === "pr" &&
          cached.repo.toLowerCase() === repo.trim().toLowerCase() &&
          cached.number === number
            ? { ...cached, ...item }
            : cached,
        ),
      });
    }
  }
  recordInboxSelfActivity({ provider: "github", kind: "pr", repo, number });
  return item;
}

export function prDiffCacheKey(
  repo: string,
  number: number,
  fullContext = false,
): string {
  return `${repo.trim().toLowerCase()}:pr:${number}${fullContext ? ":full" : ""}`;
}

export function peekGithubPrDiff(
  repo: string,
  number: number,
  fullContext = false,
): GithubPrDiff | null {
  return prDiffByKey.get(prDiffCacheKey(repo, number, fullContext)) ?? null;
}

export async function githubPrDiff(
  cwd: string,
  repo: string,
  number: number,
  options?: { fullContext?: boolean; maxAgeMs?: number },
): Promise<GithubPrDiff> {
  const fullContext = options?.fullContext === true;
  const key = prDiffCacheKey(repo, number, fullContext);
  const cached = prDiffByKey.get(key);
  if (cached && freshEnough(`diff:${key}`, options?.maxAgeMs)) return cached;
  const pending = prDiffInflight.get(key);
  if (pending) return pending;
  const generation = currentInboxCacheGeneration();
  const promise = githubTaskInvoke<GithubPrDiff>(C.prDiff, {
    cwd,
    repo,
    number,
    fullContext,
  })
    .then((diff) => {
      if (
        generation === currentInboxCacheGeneration() &&
        prDiffInflight.get(key) === promise
      ) {
        prDiffByKey.set(key, diff);
        fetchedAt.set(`diff:${key}`, Date.now());
      }
      return diff;
    })
    .finally(() => {
      if (prDiffInflight.get(key) === promise) prDiffInflight.delete(key);
    });
  prDiffInflight.set(key, promise);
  return promise;
}
