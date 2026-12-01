/**
 * Shared DTOs for the Inbox model. These types describe what the transport
 * returns and what the views consume; keeping them alone here lets the fetch,
 * cache and presentation modules share one definition without importing each
 * other's runtime code.
 */

export type GithubTaskKind = "issue" | "pr";
export type GithubPrAction =
  "merge" | "squash" | "rebase" | "draft" | "ready" | "close" | "reopen";
export type InboxKind = GithubTaskKind | "linear" | "jira";

export type GithubLabel = {
  name: string;
  color: string;
};

export type GithubAssignee = {
  login: string;
  avatarUrl?: string;
};

export type GithubWorkItem = {
  kind: GithubTaskKind;
  number: number;
  title: string;
  url: string;
  state: string;
  /** GitHub issue closure reason, such as `completed` or `not_planned`. */
  stateReason?: string;
  createdAt?: string;
  updatedAt: string;
  labels: GithubLabel[];
  assignees: GithubAssignee[];
  draft: boolean;
  repo: string;
};

export type InboxProvider =
  "github" | "linear" | "jira" | "gitlab" | "azuredevops";

export type InboxItem = Omit<GithubWorkItem, "kind"> & {
  kind: InboxKind;
  projectPath: string;
  provider: InboxProvider;
  id?: string;
  identifier?: string;
  teamId?: string;
  teamName?: string;
  /** Linear project the issue belongs to. Empty when it sits outside every project. */
  projectId?: string;
  projectName?: string;
  stateType?: string;
  /** GitLab To-Do action that caused this item to need attention. */
  attentionReason?: string;
};

export type GithubWorkItemDetails = {
  body: string;
  author: string;
  authorAvatarUrl?: string;
  baseRefName?: string;
  headRefName?: string;
  reviewDecision?: string;
};

export type GithubWorkItemComment = {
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
  replies: GithubWorkItemComment[];
};

export type GithubWorkItemCommit = {
  oid: string;
  messageHeadline: string;
  author: string;
  committedDate: string;
  url: string;
};

export type GithubWorkItemThread = {
  comments: GithubWorkItemComment[];
  commits: GithubWorkItemCommit[];
  truncated: boolean;
  reviewDecision: string;
  baseRefName: string;
  headRefName: string;
};

export type GithubPrFile = {
  path: string;
  additions: number;
  deletions: number;
};

export type GithubPrDiff = {
  additions: number;
  deletions: number;
  files: GithubPrFile[];
  patch: string;
  truncated: boolean;
};

export type GithubWorkItemQuery = {
  kind: GithubTaskKind;
  assignedToMe: boolean;
  state: "open" | "all";
  search: string;
};

export type InboxQuery = Omit<GithubWorkItemQuery, "kind"> & {
  linearHiddenTeamIds?: string[];
  jiraHiddenProjectIds?: string[];
};

export type InboxProviderErrors = Partial<Record<InboxProvider, string>>;

export type GithubStatus = {
  connected: boolean;
  installed: boolean;
  authenticated: boolean;
};

export type InboxListResult = {
  items: InboxItem[];
  errors: InboxProviderErrors;
};

export type GithubViewerPermission =
  | "ADMIN"
  | "MAINTAIN"
  | "WRITE"
  | "TRIAGE"
  | "READ";

/** One provider's slice of an inbox fetch, settled or failed. */
export type ProviderItems = { items: InboxItem[]; error?: string };
