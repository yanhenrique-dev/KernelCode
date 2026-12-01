import {
  collectRailProjects,
  normalizeProjectPath,
  sameProjectPath,
  type RecentProject,
} from "../../projects/model/recents";
import type { InboxItem, InboxKind, InboxProvider } from "./githubTasksTypes";

export function inboxProjectsForRail(
  recents: RecentProject[],
  cwd: string,
): RecentProject[] {
  const map = collectRailProjects(recents, cwd);
  const current = cwd ? map.get(normalizeProjectPath(cwd)) : undefined;
  const rest = [...map.values()].filter(
    (project) => !current || !sameProjectPath(project.path, current.path),
  );
  return current ? [current, ...rest] : rest;
}

export function uniqueInboxProjects(
  projects: readonly { path: string }[],
): { path: string }[] {
  const seen = new Set<string>();
  const unique: { path: string }[] = [];
  for (const project of projects) {
    const path = normalizeProjectPath(project.path);
    if (!path || seen.has(path)) continue;
    seen.add(path);
    unique.push({ path });
  }
  return unique;
}

export function groupProjectsByRepo(
  resolved: readonly { path: string; repo: string }[],
): { path: string; repo: string }[] {
  const seen = new Set<string>();
  const grouped: { path: string; repo: string }[] = [];
  for (const project of resolved) {
    const repo = project.repo.trim().toLowerCase();
    const key = repo || `path:${normalizeProjectPath(project.path)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    grouped.push({
      path: project.path,
      repo: project.repo.trim(),
    });
  }
  return grouped;
}

export function collectInboxResults(
  settled: PromiseSettledResult<InboxItem[]>[],
  preferredPaths: readonly string[] = [],
): { items: InboxItem[]; error?: string } {
  const batches: InboxItem[][] = [];
  const errors: unknown[] = [];
  for (const result of settled) {
    if (result.status === "fulfilled") batches.push(result.value);
    else errors.push(result.reason);
  }
  if (batches.length === 0 && errors.length > 0) {
    return { items: [], error: inboxErrorMessage(errors[0]) };
  }
  const items = dedupeInboxItems(batches.flat(), preferredPaths);
  // A batch that failed must not hide behind the ones that succeeded: the view
  // shows the error next to the partial list instead of pretending it is whole.
  if (errors.length > 0) {
    return { items, error: inboxErrorMessage(errors[0]) };
  }
  return { items };
}

export function inboxErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * `gh` shells out to `git`; a plain folder answers with Git's own "not a
 * repository" fatal, and on a mount root with the filesystem boundary. That is
 * not a failure to report: the project simply has no GitHub inbox.
 */
export function isNotGitRepositoryError(error: unknown): boolean {
  const text =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String(error ?? "");
  return /not a git repository|GIT_DISCOVERY_ACROSS_FILESYSTEM/i.test(text);
}

export function inboxIdentityKey(item: {
  provider?: InboxProvider;
  kind: InboxKind;
  number: number;
  repo: string;
  url: string;
  identifier?: string;
  id?: string;
}): string {
  if (item.provider === "linear") {
    const identity = item.identifier?.trim() || item.id?.trim();
    if (identity) return identity.toLowerCase();
    return `linear:${item.number}`;
  }
  if (item.provider === "jira") {
    // The numeric id survives an issue moving projects; its key does not.
    const identity = item.id?.trim() || item.identifier?.trim();
    if (identity) return identity.toLowerCase();
    return `jira:${item.number}`;
  }
  const repo = item.repo.trim().toLowerCase();
  if (repo) return `${repo}:${item.kind}:${item.number}`;
  const url = item.url.trim().toLowerCase();
  if (url) return url;
  return `${item.kind}:${item.number}`;
}

export function dedupeInboxItems(
  items: readonly InboxItem[],
  preferredPaths: readonly string[] = [],
): InboxItem[] {
  const rank = new Map(
    preferredPaths.map((path, index) => [normalizeProjectPath(path), index]),
  );
  const best = new Map<string, InboxItem>();
  for (const item of items) {
    // Keyed with the provider prefix so identical repo/kind/number triples
    // from different providers never collapse into one card.
    const key = inboxItemKey(item);
    const current = best.get(key);
    if (!current || preferInboxItem(item, current, rank)) best.set(key, item);
  }
  return sortInboxItems([...best.values()]);
}

function preferInboxItem(
  next: InboxItem,
  current: InboxItem,
  rank: Map<string, number>,
): boolean {
  const nextRank =
    rank.get(normalizeProjectPath(next.projectPath)) ??
    Number.POSITIVE_INFINITY;
  const currentRank =
    rank.get(normalizeProjectPath(current.projectPath)) ??
    Number.POSITIVE_INFINITY;
  if (nextRank !== currentRank) return nextRank < currentRank;
  return next.projectPath.localeCompare(current.projectPath) < 0;
}

export function sortInboxItems(items: InboxItem[]): InboxItem[] {
  return [...items].sort((a, b) => {
    const updated =
      (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0);
    if (updated !== 0) return updated;
    if (a.projectPath !== b.projectPath) {
      return a.projectPath.localeCompare(b.projectPath);
    }
    if (a.kind !== b.kind) return a.kind.localeCompare(b.kind);
    return b.number - a.number;
  });
}

export function inboxItemKey(item: InboxItem): string {
  return `${item.provider}:${inboxIdentityKey(item)}`;
}

export function inboxItemStatus(item: {
  kind: InboxKind;
  state: string;
  draft: boolean;
  stateType?: string;
}): string {
  if (item.kind === "linear") {
    const type = item.stateType?.trim().toLowerCase();
    if (type === "completed" || type === "canceled") return "Closed";
    return "Open";
  }
  if (item.kind === "jira") {
    return item.stateType?.trim().toLowerCase() === "done" ? "Closed" : "Open";
  }
  if (item.draft) return "Draft";
  if (item.state === "merged") return "Merged";
  if (item.state === "closed") return "Closed";
  return "Open";
}

export function matchesInboxQuery(item: InboxItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const kind =
    item.kind === "pr"
      ? item.provider === "gitlab"
        ? "merge request mr"
        : "pull request pr"
      : item.kind === "linear"
        ? "linear issue"
        : item.kind === "jira"
          ? "jira issue"
          : "issue";
  const haystack = [
    item.title,
    item.repo,
    item.projectPath,
    item.identifier,
    item.teamName,
    item.projectName,
    item.attentionReason,
    kind,
    `#${item.number}`,
    String(item.number),
    ...item.labels.map((label) => label.name),
    ...item.assignees.map((person) => person.login),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function filterInboxItems(
  items: readonly InboxItem[],
  query: string,
): InboxItem[] {
  return items.filter((item) => matchesInboxQuery(item, query));
}

export function inboxItemRef(item: {
  provider?: InboxProvider;
  number: number;
  identifier?: string;
}): string {
  if (item.provider === "linear" || item.provider === "jira") {
    return item.identifier?.trim() || `#${item.number}`;
  }
  return `#${item.number}`;
}
