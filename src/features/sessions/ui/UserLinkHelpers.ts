import type { MouseEvent } from "react";

import { logError } from "../../../shared/lib/log";
import type { Translate } from "../../../shared/lib/locale";
import {
  CircleDot,
  CircleX,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  type IconComponent,
} from "../../../shared/ui/icons";
import { openUrl } from "../../../platform/tauri/opener";
import type { GithubWorkItemLink } from "../data/linkPreview";
import type { GithubWorkItem } from "./UserLinkGithubModel";

export type UserLinkGithubLoadState =
  | "idle"
  | "loading"
  | "ready"
  | "unavailable";

export function openExternalLink(
  event: MouseEvent<HTMLAnchorElement>,
  url: string,
) {
  event.preventDefault();
  event.stopPropagation();
  void openUrl(url).catch((error) => {
    logError("Failed to open web link:", error);
  });
}

export function workItemStatus(
  kind: GithubWorkItemLink["kind"],
  item: GithubWorkItem | null,
  t: Translate,
): { Icon: IconComponent; label: string; className: string } {
  if (!item) {
    return {
      Icon: kind === "pr" ? GitPullRequest : CircleDot,
      label: t(kind === "pr" ? "card.inbox.pr" : "card.inbox.issue"),
      className: "text-content/50",
    };
  }
  if (item?.draft) {
    return {
      Icon: GitPullRequestDraft,
      label: t("inbox.filter.draft"),
      className: "text-content/50",
    };
  }
  if (item?.state === "merged") {
    return {
      Icon: GitMerge,
      label: t("inbox.filter.merged"),
      className: "text-violet-400/90",
    };
  }
  if (item?.state === "closed") {
    return {
      Icon: kind === "pr" ? GitPullRequestClosed : CircleX,
      label: t("inbox.filter.closed"),
      className: "text-rose-400/90",
    };
  }
  return {
    Icon: kind === "pr" ? GitPullRequest : CircleDot,
    label: t("inbox.filter.open"),
    className: "text-emerald-400/90",
  };
}

const SUMMARY_IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const SUMMARY_LINK = /\[([^\]]+)\]\([^)]*\)/g;
const SUMMARY_TAG = /<[^>]+>/g;
const SUMMARY_MARKUP = /[`*_>#~|-]+/g;
const SUMMARY_SPACE = /\s+/g;
const HEX_COLOR = /^[\da-f]{6}$/i;

export function plainTextSummary(value: string): string {
  return value
    .replace(SUMMARY_IMAGE, "")
    .replace(SUMMARY_LINK, "$1")
    .replace(SUMMARY_TAG, " ")
    .replace(SUMMARY_MARKUP, " ")
    .replace(SUMMARY_SPACE, " ")
    .trim();
}

export function labelColor(value: string): string {
  return HEX_COLOR.test(value.trim()) ? `#${value.trim()}` : "currentColor";
}
