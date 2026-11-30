import type { Translate } from "../../../shared/lib/locale";
import { isTrackerSource, type InboxSource } from "./inboxFilters";

type EmptyState = {
  source: InboxSource;
  narrowedByUser: boolean;
  searchNarrowed: boolean;
  assignedToMe: boolean;
  projectCount: number;
};

/**
 * The empty-list message, kept out of the render tree because it combines
 * source, search and filter state. `sourceLabel` is already localized.
 */
export function inboxEmptyMessage(
  state: EmptyState,
  t: Translate,
  sourceLabel: string,
): string {
  const { source, narrowedByUser, searchNarrowed, assignedToMe } = state;
  const tracker = isTrackerSource(source);

  if (narrowedByUser) {
    if (searchNarrowed) {
      if (tracker) {
        return t("inbox.list.empty_search_tracker", { source: sourceLabel });
      }
      return source === "gitlab"
        ? t("inbox.list.empty_search_mr")
        : t("inbox.list.empty_search_pr");
    }
    if (tracker) {
      return t("inbox.list.empty_filter_tracker", { source: sourceLabel });
    }
    if (source === "gitlab" || source === "azuredevops") {
      if (assignedToMe) return t("inbox.list.empty_attention");
      return source === "gitlab"
        ? t("inbox.list.empty_gitlab")
        : t("inbox.list.empty_ado");
    }
    return t("inbox.list.empty_pr");
  }

  if (tracker) {
    return t("inbox.list.empty_tracker", { source: sourceLabel });
  }
  if (source === "gitlab") {
    return state.projectCount === 0
      ? t("inbox.list.empty_project")
      : t("inbox.list.empty_search_mr");
  }
  return state.projectCount === 0
    ? t("inbox.list.empty_project")
    : t("inbox.list.empty_search_pr");
}
