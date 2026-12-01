import { linearConnected } from "./linear";
import { jiraConnected } from "./jira";
import { gitlabConnected } from "./gitlab";
import { azureDevOpsConnected } from "./azureDevOps";
import {
  currentInboxCacheGeneration,
  inboxListCacheKey,
  inboxListInflight,
  inboxListIsFresh,
  peekInboxList,
  publishInboxList,
  readInboxListCache,
  writeInboxListCache,
} from "./githubTasksCache";
import {
  collectInboxResults,
  dedupeInboxItems,
  groupProjectsByRepo,
  inboxErrorMessage,
  uniqueInboxProjects,
} from "./githubTasksInbox";
import {
  fetchJiraInboxItems,
  fetchLinearInboxItems,
  fetchRepositoryInboxItems,
} from "./githubTasksProviderAdapters";
import {
  githubRepositories,
  listGithubWorkItems,
} from "./githubTasksWorkItems";
import type {
  InboxListResult,
  InboxProviderErrors,
  InboxQuery,
  ProviderItems,
} from "./githubTasksTypes";

export async function listInboxItems(
  projects: readonly { path: string }[],
  query: InboxQuery,
  options?: { force?: boolean },
): Promise<InboxListResult> {
  const key = inboxListCacheKey(projects, query);
  if (!options?.force && inboxListIsFresh(projects, query)) {
    return peekInboxList(projects, query) ?? { items: [], errors: {} };
  }
  const pending = inboxListInflight.get(key);
  if (pending) return pending;
  const generation = currentInboxCacheGeneration();
  const promise = fetchInboxItems(projects, query)
    .then((result) => {
      // Keep the last GitHub snapshot usable while the backend waits for a
      // rate-limit reset. Other providers can continue refreshing normally.
      const cache = readInboxListCache();
      if (result.errors.github && cache?.key === key) {
        result = {
          ...result,
          items: dedupeInboxItems(
            [
              ...result.items,
              ...cache.items.filter((item) => item.provider === "github"),
            ],
            projects.map((project) => project.path),
          ),
        };
      }
      if (generation === currentInboxCacheGeneration()) {
        writeInboxListCache({ key, ...result, fetchedAt: Date.now() });
        publishInboxList(key, result);
      }
      return result;
    })
    .finally(() => {
      if (inboxListInflight.get(key) === promise) inboxListInflight.delete(key);
    });
  inboxListInflight.set(key, promise);
  return promise;
}

async function fetchInboxItems(
  projects: readonly { path: string }[],
  query: InboxQuery,
): Promise<InboxListResult> {
  const unique = uniqueInboxProjects(projects);
  const preferredPaths = unique.map((project) => project.path);
  const discovery = await Promise.allSettled(
    unique.map((project) => githubRepositories(project.path)),
  );
  const resolved = discovery.flatMap((result, index) =>
    result.status === "fulfilled"
      ? result.value.map((repo) => ({ path: unique[index]!.path, repo }))
      : [],
  );
  const grouped = groupProjectsByRepo(resolved);
  const githubJobs = grouped.flatMap((project) =>
    (["issue", "pr"] as const).map(async (kind) => {
      const items = await listGithubWorkItems(project.path, project.repo, {
        ...query,
        kind,
      });
      return items.map((item) => ({
        ...item,
        projectPath: project.path,
        provider: "github" as const,
        repo: item.repo || project.repo,
      }));
    }),
  );
  // A folder that is not a Git checkout is classified by the view
  // (isNotGitRepositoryError) into the neutral notice, so the message has to
  // reach it: dropping it here made that notice unreachable and the empty
  // state lied about why nothing was listed.
  const discoveryFailures = discovery.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  const github = collectInboxResults(
    [...(await Promise.allSettled(githubJobs)), ...discoveryFailures],
    preferredPaths,
  );
  const errors: InboxProviderErrors = {};
  if (github.error && unique.length > 0) errors.github = github.error;

  // The trackers are independent: one slow status endpoint must not add its
  // latency to every following provider. Each failure stays local to its own
  // provider and is reported beside the items the others returned.
  const [linear, jira, gitlab, azureDevOps] = await Promise.all([
    loadConnectedProviderItems(linearConnected, () => fetchLinearInboxItems(query)),
    loadConnectedProviderItems(jiraConnected, () => fetchJiraInboxItems(query)),
    loadConnectedProviderItems(gitlabConnected, () =>
      fetchRepositoryInboxItems("gitlab", unique, query, preferredPaths),
    ),
    loadConnectedProviderItems(azureDevOpsConnected, () =>
      fetchRepositoryInboxItems("azuredevops", unique, query, preferredPaths),
    ),
  ]);
  if (linear.error) errors.linear = linear.error;
  if (jira.error) errors.jira = jira.error;
  if (gitlab.error) errors.gitlab = gitlab.error;
  if (azureDevOps.error) errors.azuredevops = azureDevOps.error;

  return {
    items: dedupeInboxItems(
      [
        ...github.items,
        ...linear.items,
        ...jira.items,
        ...gitlab.items,
        ...azureDevOps.items,
      ],
      preferredPaths,
    ),
    errors,
  };
}

/** A provider whose status endpoint rejects must not take the whole inbox down. */
async function loadConnectedProviderItems(
  connected: () => Promise<{ connected: boolean }>,
  load: () => Promise<ProviderItems>,
): Promise<ProviderItems> {
  try {
    return (await connected()).connected ? await load() : { items: [] };
  } catch (error) {
    return { items: [], error: inboxErrorMessage(error) };
  }
}
