import {
  CheckCircle,
  CircleDot,
  CircleX,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  type IconComponent,
} from "../../../shared/ui/icons";
import {
  t as enT,
  type LocaleKey,
  type Translate,
} from "../../../shared/lib/locale";
import { inboxItemStatus, type InboxItem } from "./githubTasks";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

const INBOX_STATUS_KEYS: Record<string, LocaleKey> = {
  Open: "inbox.filter.open",
  Draft: "inbox.filter.draft",
  Closed: "inbox.filter.closed",
  Merged: "inbox.filter.merged",
};

export type InboxStatusMark = {
  Icon: IconComponent;
  className: string;
  label: string;
};

export function inboxStatusLabel(raw: string, tr: Translate): string {
  const key = INBOX_STATUS_KEYS[raw];
  return key ? tr(key) : raw;
}

/** Status reads from the glyph first and the color second, so it survives color blindness. */
export function inboxStatusMark(
  item: InboxItem,
  tr: Translate = enTranslate,
): InboxStatusMark {
  const raw = inboxItemStatus(item);
  const key = INBOX_STATUS_KEYS[raw];
  const label = key ? tr(key) : raw;
  const pr = item.kind === "pr";
  if (raw === "Draft") {
    return {
      Icon: GitPullRequestDraft,
      className: "text-content/50",
      label,
    };
  }
  if (raw === "Merged") {
    return { Icon: GitMerge, className: "text-violet-400/90", label };
  }
  if (raw === "Closed") {
    if (
      item.provider === "github" &&
      item.kind === "issue" &&
      item.stateReason?.trim().toLowerCase() === "completed"
    ) {
      return { Icon: CheckCircle, className: "text-violet-400/90", label };
    }
    return {
      Icon: pr ? GitPullRequestClosed : CircleX,
      className: "text-rose-400/90",
      label,
    };
  }
  return {
    Icon: pr ? GitPullRequest : CircleDot,
    className: "text-emerald-400/90",
    label,
  };
}
