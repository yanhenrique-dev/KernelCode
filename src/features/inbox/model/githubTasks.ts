/**
 * Inbox model facade.
 *
 * The implementation is split by responsibility: DTOs in `githubTasksTypes`,
 * shared caches in `githubTasksCache`, GitHub transport in
 * `githubTasksWorkItems`/`githubTasksPr`, provider fan-in in
 * `githubTasksProviders`, and the pure folding helpers in
 * `githubTasksInbox`/`githubTasksComposer`. This module keeps the historical
 * import surface so views and hooks depend on one path.
 */

export type {
  GithubAssignee,
  GithubLabel,
  GithubPrAction,
  GithubPrDiff,
  GithubPrFile,
  GithubStatus,
  GithubTaskKind,
  GithubViewerPermission,
  GithubWorkItem,
  GithubWorkItemComment,
  GithubWorkItemCommit,
  GithubWorkItemDetails,
  GithubWorkItemQuery,
  GithubWorkItemThread,
  InboxItem,
  InboxKind,
  InboxListResult,
  InboxProvider,
  InboxProviderErrors,
  InboxQuery,
} from "./githubTasksTypes";

export {
  GITHUB_WORK_ITEM_FRESH_MS,
  clearInboxCache,
  inboxListCacheKey,
  inboxListIsFresh,
  peekInboxList,
  subscribeInboxList,
} from "./githubTasksCache";

export {
  githubCanWrite,
  githubRepo,
  githubRepoPermission,
  githubRepositories,
  githubStatus,
  githubWorkItem,
  listGithubWorkItems,
  peekGithubWorkItem,
} from "./githubTasksWorkItems";

export {
  detailsCacheKey,
  githubWorkItemComment,
  githubWorkItemDetails,
  githubWorkItemThread,
  peekGithubWorkItemDetails,
  peekGithubWorkItemThread,
} from "./githubTasksWorkItemDetail";

export {
  githubPrAction,
  githubPrDiff,
  peekGithubPrDiff,
  prDiffCacheKey,
} from "./githubTasksPr";

export {
  formatGithubQuery,
  formatRelativeTime,
  githubAvatarUrl,
  githubReviewDecisionLabel,
  githubReviewStateLabel,
  gitlabAttentionLabel,
  inboxPersonAvatarUrl,
} from "./githubTasksFormat";

export { listInboxItems } from "./githubTasksProviders";

export {
  collectInboxResults,
  dedupeInboxItems,
  filterInboxItems,
  groupProjectsByRepo,
  inboxIdentityKey,
  inboxItemKey,
  inboxItemRef,
  inboxItemStatus,
  inboxProjectsForRail,
  isNotGitRepositoryError,
  matchesInboxQuery,
  sortInboxItems,
  uniqueInboxProjects,
} from "./githubTasksInbox";

export type { InboxComposerCard } from "./githubTasksComposer";

export {
  composeInboxMessage,
  inboxComposerCard,
  inboxStartDraft,
} from "./githubTasksComposer";
