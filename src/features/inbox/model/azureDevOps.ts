import { inboxInvoke } from "./inboxBridge";
import { recordInboxSelfActivity } from "./inboxSelfActivity";
import { normalizeProjectPath } from "../../projects/model/recents";

export type AzureDevOpsKind = "issue" | "pr";

export type AzureDevOpsStatus = {
  connected: boolean;
  url: string;
  organization: string;
};

export type AzureDevOpsWorkItem = {
  kind: AzureDevOpsKind;
  number: number;
  title: string;
  url: string;
  state: string;
  updatedAt: string;
  labels: { name: string; color: string }[];
  assignees: { login: string; avatarUrl?: string }[];
  draft: boolean;
  repo: string;
  attentionReason: string;
};

export type AzureDevOpsWorkItemDetails = {
  body: string;
  author: string;
  authorAvatarUrl?: string;
  baseRefName?: string;
  headRefName?: string;
  reviewDecision?: string;
};

export type AzureDevOpsWorkItemComment = {
  id: string;
  kind: string;
  author: string;
  authorAvatarUrl?: string;
  body: string;
  createdAt: string;
  url: string;
  state: string;
  path: string;
  line: number | null;
  resolved: boolean;
  threadId: string;
  replies: AzureDevOpsWorkItemComment[];
};

export type AzureDevOpsWorkItemThread = {
  comments: AzureDevOpsWorkItemComment[];
  truncated: boolean;
  reviewDecision: string;
  baseRefName: string;
  headRefName: string;
};

export type AzureDevOpsMrDiff = {
  additions: number;
  deletions: number;
  files: { path: string; additions: number; deletions: number }[];
  patch: string;
  truncated: boolean;
};

export const AZUREDEVOPS_CHANGE_EVENT = "kernelcode:azuredevops-change";

const repoByPath = new Map<string, string>();
const detailsByKey = new Map<string, AzureDevOpsWorkItemDetails>();
const detailsInflight = new Map<string, Promise<AzureDevOpsWorkItemDetails>>();
const threadByKey = new Map<string, AzureDevOpsWorkItemThread>();
const threadInflight = new Map<string, Promise<AzureDevOpsWorkItemThread>>();
const diffByKey = new Map<string, AzureDevOpsMrDiff>();
const diffInflight = new Map<string, Promise<AzureDevOpsMrDiff>>();

let cacheGeneration = 0;

function itemKey(repo: string, kind: AzureDevOpsKind, number: number): string {
  return `${repo.trim().toLowerCase()}:${kind}:${number}`;
}

/**
 * One shared request per key. The identity check keeps a request that was
 * superseded by a cache clear (for example an organization change) from
 * writing stale data back into the cache when it finally resolves.
 */
function loadInflight<T>(
  inflight: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>,
  cache: (value: T) => void,
): Promise<T> {
  const cached = inflight.get(key);
  if (cached) return cached;
  const pending = load()
    .then((value) => {
      if (inflight.get(key) === pending) cache(value);
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === pending) inflight.delete(key);
    });
  inflight.set(key, pending);
  return pending;
}

export function clearAzureDevOpsCache() {
  cacheGeneration += 1;
  repoByPath.clear();
  detailsByKey.clear();
  detailsInflight.clear();
  threadByKey.clear();
  threadInflight.clear();
  diffByKey.clear();
  diffInflight.clear();
}

export function azureDevOpsConnected(): Promise<AzureDevOpsStatus> {
  return inboxInvoke<AzureDevOpsStatus>("azure_devops_status");
}

export async function saveAzureDevOpsConfig(
  url: string,
  token: string,
): Promise<AzureDevOpsStatus> {
  const status = await inboxInvoke<AzureDevOpsStatus>("azure_devops_set_config", {
    url: url.trim(),
    token: token.trim(),
  });
  clearAzureDevOpsCache();
  notifyAzureDevOpsChange();
  return status;
}

export async function disconnectAzureDevOps(
  url: string,
): Promise<AzureDevOpsStatus> {
  const status = await inboxInvoke<AzureDevOpsStatus>("azure_devops_set_config", {
    url: url.trim(),
    token: "",
  });
  clearAzureDevOpsCache();
  notifyAzureDevOpsChange();
  return status;
}

export async function azureDevOpsRepo(cwd: string): Promise<string> {
  const key = normalizeProjectPath(cwd);
  const cached = repoByPath.get(key);
  if (cached !== undefined) return cached;
  const generation = cacheGeneration;
  const repo = await inboxInvoke<string>("azure_devops_repo", { cwd });
  // A config change clears this cache while the lookup is in flight; a late
  // answer must not restore the previous organization's repository.
  if (generation === cacheGeneration) repoByPath.set(key, repo);
  return repo;
}

export function listAzureDevOpsWorkItems(
  cwd: string,
  query: {
    kind: AzureDevOpsKind;
    assignedToMe: boolean;
    state: "open" | "all";
    limit?: number;
  },
): Promise<AzureDevOpsWorkItem[]> {
  return inboxInvoke<AzureDevOpsWorkItem[]>("azure_devops_list_work_items", {
    cwd,
    kind: query.kind,
    assignedToMe: query.assignedToMe,
    state: query.state,
    limit: query.limit,
  });
}

export function listAzureDevOpsTodos(query: {
  kind: AzureDevOpsKind;
  limit?: number;
}): Promise<AzureDevOpsWorkItem[]> {
  return inboxInvoke<AzureDevOpsWorkItem[]>("azure_devops_list_todos", {
    kind: query.kind,
    limit: query.limit,
  });
}

export function peekAzureDevOpsWorkItemDetails(
  repo: string,
  kind: AzureDevOpsKind,
  number: number,
): AzureDevOpsWorkItemDetails | null {
  return detailsByKey.get(itemKey(repo, kind, number)) ?? null;
}

export async function azureDevOpsWorkItemDetails(
  repo: string,
  kind: AzureDevOpsKind,
  number: number,
): Promise<AzureDevOpsWorkItemDetails> {
  const key = itemKey(repo, kind, number);
  return loadInflight(
    detailsInflight,
    key,
    () =>
      inboxInvoke<AzureDevOpsWorkItemDetails>(
        "azure_devops_work_item_details",
        { repo, kind, number },
      ),
    (details) => detailsByKey.set(key, details),
  );
}

export function peekAzureDevOpsWorkItemThread(
  repo: string,
  kind: AzureDevOpsKind,
  number: number,
): AzureDevOpsWorkItemThread | null {
  return threadByKey.get(itemKey(repo, kind, number)) ?? null;
}

export async function azureDevOpsWorkItemThread(
  repo: string,
  kind: AzureDevOpsKind,
  number: number,
  options?: { force?: boolean },
): Promise<AzureDevOpsWorkItemThread> {
  const key = itemKey(repo, kind, number);
  if (options?.force) {
    threadByKey.delete(key);
    threadInflight.delete(key);
  }
  return loadInflight(
    threadInflight,
    key,
    () =>
      inboxInvoke<AzureDevOpsWorkItemThread>("azure_devops_work_item_thread", {
        repo,
        kind,
        number,
      }),
    (thread) => threadByKey.set(key, thread),
  );
}

export async function azureDevOpsWorkItemComment(
  repo: string,
  kind: AzureDevOpsKind,
  number: number,
  body: string,
): Promise<string> {
  const url = await inboxInvoke<string>("azure_devops_work_item_comment", {
    repo,
    kind,
    number,
    body: body.trim(),
  });
  const key = itemKey(repo, kind, number);
  threadByKey.delete(key);
  threadInflight.delete(key);
  recordInboxSelfActivity({ provider: "azuredevops", kind, repo, number });
  return url;
}

export function peekAzureDevOpsMrDiff(
  repo: string,
  number: number,
): AzureDevOpsMrDiff | null {
  return diffByKey.get(itemKey(repo, "pr", number)) ?? null;
}

export async function azureDevOpsMrDiff(
  repo: string,
  number: number,
): Promise<AzureDevOpsMrDiff> {
  const key = itemKey(repo, "pr", number);
  return loadInflight(
    diffInflight,
    key,
    () => inboxInvoke<AzureDevOpsMrDiff>("azure_devops_mr_diff", { repo, number }),
    (diff) => diffByKey.set(key, diff),
  );
}

export function notifyAzureDevOpsChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(AZUREDEVOPS_CHANGE_EVENT));
}
