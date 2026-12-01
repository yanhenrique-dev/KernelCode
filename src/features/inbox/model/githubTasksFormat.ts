import {
  getIntlLocale,
  loadLocale,
  t as enT,
  type Translate,
} from "../../../shared/lib/locale";
import type { GithubWorkItemQuery, InboxProvider } from "./githubTasksTypes";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export const tr = (
  key: Parameters<typeof enT>[1],
  vars?: Record<string, string | number>,
) => enT(loadLocale(), key, vars);

export function formatGithubQuery(query: GithubWorkItemQuery): string {
  const parts: string[] = [];
  if (query.assignedToMe) parts.push("assignee:@me");
  parts.push(query.kind === "pr" ? "is:pr" : "is:issue");
  if (query.state === "open") parts.push("is:open");
  const text = query.search.trim();
  if (text) parts.push(text);
  return parts.join(" ");
}

export function githubAvatarUrl(login: string, size = 64): string {
  const name = login.trim();
  if (!name) return "";
  return `https://avatars.githubusercontent.com/${encodeURIComponent(name)}?s=${size}`;
}

export function inboxPersonAvatarUrl(
  provider: InboxProvider,
  login: string,
  avatarUrl?: string,
): string {
  const explicit = avatarUrl?.trim() ?? "";
  if (explicit) return explicit;
  if (provider === "github") return githubAvatarUrl(login);
  return "";
}

export function formatRelativeTime(
  iso: string,
  now = Date.now(),
  locale: string = getIntlLocale(),
): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const delta = Math.round((then - now) / 1000);
  const abs = Math.abs(delta);
  const divisions: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "second"],
    [60, "minute"],
    [24, "hour"],
    [7, "day"],
    [4.34524, "week"],
    [12, "month"],
    [Number.POSITIVE_INFINITY, "year"],
  ];
  let value = delta;
  let unit: Intl.RelativeTimeFormatUnit = "second";
  let amount = abs;
  for (const [step, next] of divisions) {
    unit = next;
    if (amount < step) break;
    value = Math.round(value / step);
    amount = Math.abs(value);
  }
  try {
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
      value,
      unit,
    );
  } catch {
    return "";
  }
}

export function githubReviewDecisionLabel(decision: string): string {
  switch (decision.trim().toUpperCase()) {
    case "APPROVED":
      return tr("inbox.review.approved");
    case "CHANGES_REQUESTED":
      return tr("inbox.review.decision_changes");
    case "REVIEW_REQUIRED":
      return tr("inbox.review.decision_required");
    default:
      return "";
  }
}

export function githubReviewStateLabel(
  state: string,
  tr: Translate = enTranslate,
): string {
  switch (state.trim().toUpperCase()) {
    case "APPROVED":
      return tr("inbox.review.approved");
    case "CHANGES_REQUESTED":
      return tr("inbox.review.changes_requested");
    case "DISMISSED":
      return tr("inbox.review.dismissed");
    case "COMMENTED":
      return tr("inbox.review.commented");
    default:
      return "";
  }
}

export function gitlabAttentionLabel(
  reason: string,
  tr: Translate = enTranslate,
): string {
  const action = reason.trim().toLowerCase();
  switch (action) {
    case "assigned":
      return tr("inbox.attention.assigned");
    case "mentioned":
    case "directly_addressed":
      return tr("inbox.attention.mentioned");
    case "review_requested":
      return tr("inbox.attention.review_requested");
    case "review_submitted":
      return tr("inbox.attention.review_submitted");
    case "approval_required":
      return tr("inbox.attention.approval_required");
    case "build_failed":
      return tr("inbox.attention.build_failed");
    case "unmergeable":
      return tr("inbox.attention.unmergeable");
    case "merge_train_removed":
      return tr("inbox.attention.merge_train_removed");
    case "member_access_requested":
      return tr("inbox.attention.member_access_requested");
    case "marked":
      return tr("inbox.attention.marked");
    default:
      return action
        .split("_")
        .filter(Boolean)
        .map((word, index) =>
          index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word,
        )
        .join(" ");
  }
}
