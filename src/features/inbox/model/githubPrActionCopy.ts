import {
  loadLocale,
  t as tStatic,
  type Translate,
} from "../../../shared/lib/locale";
import type { GithubPrAction } from "./githubTasks";

export const githubPrMergeOptions = () => {
  const trNow = (
    key: Parameters<typeof tStatic>[1],
    vars?: Record<string, string | number>,
  ) => tStatic(loadLocale(), key, vars);
  return [
    {
      action: "merge" as const,
      label: trNow("inbox.pr.option_merge"),
      description: trNow("inbox.pr.option_merge_desc"),
    },
    {
      action: "squash" as const,
      label: trNow("inbox.pr.option_squash"),
      description: trNow("inbox.pr.option_squash_desc"),
    },
    {
      action: "rebase" as const,
      label: trNow("inbox.pr.option_rebase"),
      description: trNow("inbox.pr.option_rebase_desc"),
    },
  ];
};

export const PR_ACTION_PRESS =
  "transition-transform duration-[120ms] ease-[var(--motion-ease-out)] active:scale-[0.97] motion-reduce:transition-none";

export function githubPrActionCopy(
  t: Translate,
  action: GithubPrAction,
  baseRef: string,
  headRef: string,
): { title: string; detail: string; confirm: string; progress: string } {
  const source = headRef ? `“${headRef}”` : t("inbox.pr.this_branch");
  const destination = baseRef ? `“${baseRef}”` : t("inbox.pr.base_branch");
  const merging = t("inbox.pr.progress_merging");
  switch (action) {
    case "merge":
      return {
        title: t("inbox.pr.merge_title"),
        detail: t("inbox.pr.merge_detail", { source, destination }),
        confirm: t("inbox.pr.confirm_merge"),
        progress: merging,
      };
    case "squash":
      return {
        title: t("inbox.pr.squash_title"),
        detail: t("inbox.pr.squash_detail", { source, destination }),
        confirm: t("inbox.pr.confirm_squash"),
        progress: merging,
      };
    case "rebase":
      return {
        title: t("inbox.pr.rebase_title"),
        detail: t("inbox.pr.rebase_detail", { source, destination }),
        confirm: t("inbox.pr.confirm_rebase"),
        progress: merging,
      };
    case "draft":
      return {
        title: t("inbox.pr.draft_title"),
        detail: t("inbox.pr.draft_detail"),
        confirm: t("inbox.pr.confirm_draft"),
        progress: t("inbox.pr.progress_converting"),
      };
    case "ready":
      return {
        title: t("inbox.pr.ready_title"),
        detail: t("inbox.pr.ready_detail"),
        confirm: t("inbox.pr.confirm_ready"),
        progress: t("inbox.pr.progress_updating"),
      };
    case "close":
      return {
        title: t("inbox.pr.close_title"),
        detail: t("inbox.pr.close_detail"),
        confirm: t("inbox.pr.confirm_close_pr"),
        progress: t("inbox.pr.progress_closing"),
      };
    case "reopen":
      return {
        title: t("inbox.pr.reopen_title"),
        detail: t("inbox.pr.reopen_detail"),
        confirm: t("inbox.pr.confirm_reopen"),
        progress: t("inbox.pr.progress_reopening"),
      };
  }
  return {
    title: t("inbox.pr.merge_title"),
    detail: t("inbox.pr.merge_detail", { source, destination }),
    confirm: t("inbox.pr.confirm_merge"),
    progress: merging,
  };
}
