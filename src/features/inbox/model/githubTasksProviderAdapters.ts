import {
  linearTeamIdsForFetch,
  listLinearIssues,
  listLinearTeams,
  loadHiddenLinearTeamIds,
  type LinearIssue,
} from "./linear";
import {
  jiraProjectIdsForFetch,
  listJiraIssues,
  listJiraProjects,
  loadHiddenJiraProjectIds,
  type JiraIssue,
} from "./jira";
import {
  gitlabRepo,
  listGitlabTodos,
  listGitlabWorkItems,
  type GitlabWorkItem,
} from "./gitlab";
import {
  azureDevOpsRepo,
  listAzureDevOpsTodos,
  listAzureDevOpsWorkItems,
  type AzureDevOpsWorkItem,
} from "./azureDevOps";
import { INBOX_ALL_LIMIT } from "./githubTasksCache";
import {
  collectInboxResults,
  groupProjectsByRepo,
} from "./githubTasksInbox";
import type {
  InboxItem,
  InboxQuery,
  ProviderItems,
} from "./githubTasksTypes";

export async function fetchLinearInboxItems(
  query: InboxQuery,
): Promise<ProviderItems> {
  const hiddenIds = query.linearHiddenTeamIds ?? loadHiddenLinearTeamIds();
  let teamIds: string[] | null = null;
  if (hiddenIds.length > 0) {
    teamIds = linearTeamIdsForFetch(await listLinearTeams(), hiddenIds);
    if (teamIds?.length === 0) return { items: [] };
  }
  const issues = await listLinearIssues({
    assignedToMe: query.assignedToMe,
    state: query.state,
    teamIds: teamIds ?? [],
    limit: query.state === "all" ? INBOX_ALL_LIMIT : undefined,
  });
  const hidden = new Set(hiddenIds);
  return {
    items: issues
      .filter((issue) => hidden.size === 0 || !hidden.has(issue.teamId))
      .map(linearIssueToInboxItem),
  };
}

function linearIssueToInboxItem(issue: LinearIssue): InboxItem {
  return {
    provider: "linear",
    kind: "linear",
    id: issue.id,
    identifier: issue.identifier,
    number: issue.number,
    title: issue.title,
    url: issue.url,
    state: issue.state,
    stateType: issue.stateType,
    updatedAt: issue.updatedAt,
    labels: issue.labels,
    assignees: issue.assignees,
    draft: false,
    repo: issue.repo,
    teamId: issue.teamId,
    teamName: issue.teamName,
    projectId: issue.projectId || "",
    projectName: issue.projectName || "",
    projectPath: issue.projectPath || "",
  };
}

export async function fetchJiraInboxItems(
  query: InboxQuery,
): Promise<ProviderItems> {
  const hiddenIds = query.jiraHiddenProjectIds ?? loadHiddenJiraProjectIds();
  let projectIds: string[] | null = null;
  if (hiddenIds.length > 0) {
    projectIds = jiraProjectIdsForFetch(await listJiraProjects(), hiddenIds);
    if (projectIds?.length === 0) return { items: [] };
  }
  const issues = await listJiraIssues({
    assignedToMe: query.assignedToMe,
    state: query.state,
    projectIds: projectIds ?? [],
    limit: query.state === "all" ? INBOX_ALL_LIMIT : undefined,
  });
  const hidden = new Set(hiddenIds);
  return {
    items: issues
      .filter((issue) => hidden.size === 0 || !hidden.has(issue.teamId))
      .map(jiraIssueToInboxItem),
  };
}

function jiraIssueToInboxItem(issue: JiraIssue): InboxItem {
  return {
    provider: "jira",
    kind: "jira",
    id: issue.id,
    identifier: issue.identifier,
    number: issue.number,
    title: issue.title,
    url: issue.url,
    state: issue.state,
    stateType: issue.stateType,
    updatedAt: issue.updatedAt,
    labels: issue.labels,
    assignees: issue.assignees,
    draft: false,
    repo: issue.repo,
    teamId: issue.teamId,
    teamName: issue.teamName,
    projectPath: issue.projectPath || "",
  };
}

export async function fetchRepositoryInboxItems(
  provider: "gitlab" | "azuredevops",
  projects: readonly { path: string }[],
  query: InboxQuery,
  preferredPaths: readonly string[],
): Promise<ProviderItems> {
  const { findRepo, listTodos, listWorkItems, toInboxItem } =
    provider === "gitlab"
      ? {
          findRepo: gitlabRepo,
          listTodos: listGitlabTodos,
          listWorkItems: listGitlabWorkItems,
          toInboxItem: gitlabWorkItemToInboxItem,
        }
      : {
          findRepo: azureDevOpsRepo,
          listTodos: listAzureDevOpsTodos,
          listWorkItems: listAzureDevOpsWorkItems,
          toInboxItem: azureDevOpsWorkItemToInboxItem,
        };
  const resolved = await Promise.all(
    projects.map(async (project) => {
      try {
        return {
          path: project.path,
          repo: (await findRepo(project.path)).trim(),
        };
      } catch {
        return { path: project.path, repo: "" };
      }
    }),
  );
  const grouped = groupProjectsByRepo(
    resolved.filter((project) => project.repo.length > 0),
  );

  if (query.assignedToMe) {
    const localPathByRepo = new Map(
      grouped.map((project) => [project.repo.toLowerCase(), project.path]),
    );
    const jobs = (["issue", "pr"] as const).map(async (kind) => {
      const items = await listTodos({
        kind,
        limit: query.state === "all" ? INBOX_ALL_LIMIT : undefined,
      });
      return items.map((item) =>
        toInboxItem(
          item,
          localPathByRepo.get(item.repo.toLowerCase()) ?? "",
          item.repo,
        ),
      );
    });
    return collectInboxResults(await Promise.allSettled(jobs), preferredPaths);
  }

  const jobs = grouped.flatMap((project) =>
    (["issue", "pr"] as const).map(async (kind) => {
      const items = await listWorkItems(project.path, {
        kind,
        assignedToMe: false,
        state: query.state,
        limit: query.state === "all" ? INBOX_ALL_LIMIT : undefined,
      });
      return items.map((item) => toInboxItem(item, project.path, project.repo));
    }),
  );
  return collectInboxResults(await Promise.allSettled(jobs), preferredPaths);
}

function gitlabWorkItemToInboxItem(
  item: GitlabWorkItem,
  projectPath: string,
  repo: string,
): InboxItem {
  return {
    ...item,
    provider: "gitlab",
    repo: item.repo || repo,
    projectPath,
  };
}

function azureDevOpsWorkItemToInboxItem(
  item: AzureDevOpsWorkItem,
  projectPath: string,
  repo: string,
): InboxItem {
  return {
    ...item,
    provider: "azuredevops",
    repo: item.repo || repo,
    projectPath,
  };
}
