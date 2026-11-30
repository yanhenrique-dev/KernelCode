import { inboxInvoke } from "./inboxBridge";
import { writeJson } from "../../../shared/lib/storage";
import { loadHiddenIds, visibleIdsForFetch } from "./inboxHiddenIds";
import { recordInboxSelfActivity } from "./inboxSelfActivity";

export type LinearTeam = {
  id: string;
  key: string;
  name: string;
};

export type LinearIssue = {
  provider: "linear";
  kind: "linear";
  id: string;
  identifier: string;
  number: number;
  title: string;
  url: string;
  state: string;
  stateType: string;
  updatedAt: string;
  labels: { name: string; color: string }[];
  assignees: { login: string; avatarUrl?: string }[];
  draft: boolean;
  repo: string;
  teamId: string;
  teamName: string;
  projectId: string;
  projectName: string;
  projectPath: string;
};

export type LinearIssueDetails = {
  body: string;
  author: string;
  authorAvatarUrl?: string;
};

export type LinearIssueComment = {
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
  replies: LinearIssueComment[];
};

export type LinearIssueThread = {
  comments: LinearIssueComment[];
  truncated: boolean;
  reviewDecision: string;
  baseRefName: string;
  headRefName: string;
};

export type LinearStatus = {
  connected: boolean;
};

const TEAM_IDS_KEY = "kernelcode.linearHiddenTeams";
export const LINEAR_CHANGE_EVENT = "kernelcode:linear-change";

const detailsById = new Map<string, LinearIssueDetails>();
const threadById = new Map<string, LinearIssueThread>();
const threadInflight = new Map<string, Promise<LinearIssueThread>>();

let cacheGeneration = 0;

/** Token changes and global Inbox refreshes must not reuse the old account's data. */
export function clearLinearCache() {
  cacheGeneration += 1;
  detailsById.clear();
  threadById.clear();
  threadInflight.clear();
}

export function linearConnected(): Promise<LinearStatus> {
  return inboxInvoke<LinearStatus>("linear_status");
}

export async function saveLinearToken(token: string): Promise<LinearStatus> {
  const status = await inboxInvoke<LinearStatus>("linear_set_token", {
    token: token.trim(),
  });
  clearLinearCache();
  return status;
}

export async function disconnectLinear(): Promise<LinearStatus> {
  const status = await inboxInvoke<LinearStatus>("linear_set_token", {
    token: "",
  });
  clearLinearCache();
  return status;
}

export function listLinearTeams(): Promise<LinearTeam[]> {
  return inboxInvoke<LinearTeam[]>("linear_list_teams");
}

/** `null` means do not filter by team. `[]` means every known team is hidden. */
export function linearTeamIdsForFetch(
  teams: readonly LinearTeam[],
  hiddenIds: readonly string[],
): string[] | null {
  return visibleIdsForFetch(teams, hiddenIds);
}

export function listLinearIssues(query: {
  assignedToMe: boolean;
  state: "open" | "all";
  teamIds: string[];
  limit?: number;
}): Promise<LinearIssue[]> {
  return inboxInvoke<LinearIssue[]>("linear_list_issues", {
    assignedToMe: query.assignedToMe,
    state: query.state,
    teamIds: query.teamIds,
    limit: query.limit,
  });
}

export function peekLinearIssueDetails(id: string): LinearIssueDetails | null {
  return detailsById.get(id) ?? null;
}

export async function linearIssueDetails(
  id: string,
): Promise<LinearIssueDetails> {
  const generation = cacheGeneration;
  const details = await inboxInvoke<LinearIssueDetails>("linear_issue_details", {
    id,
  });
  if (generation === cacheGeneration) detailsById.set(id, details);
  return details;
}

export function peekLinearIssueThread(id: string): LinearIssueThread | null {
  return threadById.get(id) ?? null;
}

export async function linearIssueThread(
  id: string,
  options?: { force?: boolean },
): Promise<LinearIssueThread> {
  if (options?.force) {
    threadById.delete(id);
    threadInflight.delete(id);
  }
  const pending = threadInflight.get(id);
  if (pending) return pending;
  const generation = cacheGeneration;
  const promise = inboxInvoke<LinearIssueThread>("linear_issue_thread", { id })
    .then((thread) => {
      if (
        generation === cacheGeneration &&
        threadInflight.get(id) === promise
      ) {
        threadById.set(id, thread);
      }
      return thread;
    })
    .finally(() => {
      if (threadInflight.get(id) === promise) threadInflight.delete(id);
    });
  threadInflight.set(id, promise);
  return promise;
}

export async function linearIssueComment(
  id: string,
  body: string,
  options?: { parentId?: string },
): Promise<string> {
  const url = await inboxInvoke<string>("linear_issue_comment", {
    id,
    body: body.trim(),
    parentId: options?.parentId?.trim() ?? "",
  });
  threadById.delete(id);
  threadInflight.delete(id);
  recordInboxSelfActivity({ provider: "linear", kind: "linear", id });
  return url;
}

export function loadHiddenLinearTeamIds(): string[] {
  return loadHiddenIds(TEAM_IDS_KEY);
}

export function saveHiddenLinearTeamIds(ids: string[]) {
  writeJson(TEAM_IDS_KEY, ids);
  notifyLinearChange();
}

export function notifyLinearChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(LINEAR_CHANGE_EVENT));
}
