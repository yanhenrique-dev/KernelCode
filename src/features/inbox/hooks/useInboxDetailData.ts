import { useEffect, useState } from "react";
import type { Translate } from "../../../shared/lib/locale";
import {
  azureDevOpsMrDiff,
  azureDevOpsWorkItemDetails,
  peekAzureDevOpsMrDiff,
  peekAzureDevOpsWorkItemDetails,
} from "../model/azureDevOps";
import {
  githubPrDiff,
  githubWorkItemDetails,
  GITHUB_WORK_ITEM_FRESH_MS,
  peekGithubPrDiff,
  peekGithubWorkItemDetails,
  type GithubPrDiff,
  type GithubWorkItemDetails,
  type InboxItem,
} from "../model/githubTasks";
import {
  gitlabMrDiff,
  gitlabWorkItemDetails,
  peekGitlabMrDiff,
  peekGitlabWorkItemDetails,
} from "../model/gitlab";
import {
  jiraIssueDetails,
  peekJiraIssueDetails,
} from "../model/jira";
import { linearIssueDetails, peekLinearIssueDetails } from "../model/linear";

export function useInboxDetailData({
  item,
  panel,
  revision,
  tab,
  diffMode,
  t,
}: {
  item: InboxItem;
  panel: boolean;
  revision: number;
  tab: "summary" | "code" | "checks";
  diffMode: "hunks" | "full";
  t: Translate;
}) {
  const linear = item.provider === "linear";
  const jira = item.provider === "jira";
  const tracker = linear || jira;
  const jiraKey = jira ? (item.identifier ?? "") : "";
  const gitlab = item.provider === "gitlab";
  const azuredevops = item.provider === "azuredevops";
  const isPr = !tracker && item.kind === "pr";
  const githubKind =
    item.provider === "github" && (item.kind === "issue" || item.kind === "pr")
      ? item.kind
      : null;
  const gitlabKind =
    gitlab && (item.kind === "issue" || item.kind === "pr") ? item.kind : null;
  const azureDevOpsKind =
    azuredevops && (item.kind === "issue" || item.kind === "pr")
      ? item.kind
      : null;

  const cached = linear
    ? peekLinearIssueDetails(item.id ?? "")
    : jira
      ? peekJiraIssueDetails(jiraKey)
      : gitlabKind
        ? peekGitlabWorkItemDetails(item.repo, gitlabKind, item.number)
        : azureDevOpsKind
          ? peekAzureDevOpsWorkItemDetails(
              item.repo,
              azureDevOpsKind,
              item.number,
            )
          : githubKind
            ? peekGithubWorkItemDetails(item.repo, githubKind, item.number)
            : null;
  const cachedDiff = isPr
    ? gitlab
      ? peekGitlabMrDiff(item.repo, item.number)
      : azuredevops
        ? peekAzureDevOpsMrDiff(item.repo, item.number)
        : peekGithubPrDiff(item.repo, item.number)
    : null;
  const [details, setDetails] = useState<GithubWorkItemDetails | null>(cached);
  const [loading, setLoading] = useState(cached == null);
  const [error, setError] = useState<string | null>(null);
  // Reopening the side panel reuses recent GitHub data. Inbox keeps refetching
  // so its explicit refresh stays live.
  const panelMaxAge = panel ? GITHUB_WORK_ITEM_FRESH_MS : undefined;
  // The panel summary lists changed files, so it shares the Code tab's fetch.
  const diffWanted = tab === "code" || (panel && tab === "summary");
  const fullFile =
    item.provider === "github" && item.kind === "pr" && diffMode === "full";
  const [prDiff, setPrDiff] = useState<GithubPrDiff | null>(cachedDiff);
  const [diffLoading, setDiffLoading] = useState(isPr && cachedDiff == null);
  const [diffError, setDiffError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cachedDetails = linear
      ? peekLinearIssueDetails(item.id ?? "")
      : jira
        ? peekJiraIssueDetails(jiraKey)
        : gitlabKind
          ? peekGitlabWorkItemDetails(item.repo, gitlabKind, item.number)
          : azureDevOpsKind
            ? peekAzureDevOpsWorkItemDetails(
                item.repo,
                azureDevOpsKind,
                item.number,
              )
            : githubKind
              ? peekGithubWorkItemDetails(item.repo, githubKind, item.number)
              : null;
    if (cachedDetails) {
      setDetails(cachedDetails);
      setLoading(false);
      setError(null);
    } else {
      setLoading(true);
      setError(null);
      setDetails(null);
    }
    const pending = linear
      ? item.id
        ? linearIssueDetails(item.id)
        : Promise.reject(new Error(t("inbox.detail.missing_linear")))
      : jira
        ? jiraKey
          ? jiraIssueDetails(jiraKey)
          : Promise.reject(new Error(t("inbox.detail.missing_jira")))
        : gitlabKind
          ? gitlabWorkItemDetails(item.repo, gitlabKind, item.number)
          : azureDevOpsKind
            ? azureDevOpsWorkItemDetails(
                item.repo,
                azureDevOpsKind,
                item.number,
              )
            : githubKind
              ? githubWorkItemDetails(
                  item.projectPath,
                  item.repo,
                  githubKind,
                  item.number,
                  { maxAgeMs: panelMaxAge },
                )
              : Promise.reject(new Error(t("inbox.detail.unknown")));
    void pending
      .then((next) => {
        if (cancelled) return;
        setDetails(next);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (cachedDetails) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    azureDevOpsKind,
    githubKind,
    gitlabKind,
    item.id,
    item.number,
    item.projectPath,
    item.repo,
    jira,
    jiraKey,
    linear,
    panelMaxAge,
    revision,
    t,
  ]);

  useEffect(() => {
    if (!isPr || !diffWanted) return;
    let cancelled = false;
    const cachedDiff = gitlab
      ? peekGitlabMrDiff(item.repo, item.number)
      : azuredevops
        ? peekAzureDevOpsMrDiff(item.repo, item.number)
        : peekGithubPrDiff(item.repo, item.number, fullFile);
    if (cachedDiff) {
      setPrDiff(cachedDiff);
      setDiffLoading(false);
      setDiffError(null);
    } else {
      setDiffLoading(true);
      setDiffError(null);
      setPrDiff(null);
    }
    const pending = gitlab
      ? gitlabMrDiff(item.repo, item.number)
      : azuredevops
        ? azureDevOpsMrDiff(item.repo, item.number)
        : githubPrDiff(item.projectPath, item.repo, item.number, {
            fullContext: fullFile,
            maxAgeMs: panelMaxAge,
          });
    void pending
      .then((next) => {
        if (cancelled) return;
        setPrDiff(next);
        setDiffError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (cachedDiff) return;
        setDiffError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setDiffLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    azuredevops,
    diffWanted,
    fullFile,
    gitlab,
    isPr,
    item.number,
    item.projectPath,
    item.repo,
    panelMaxAge,
    revision,
  ]);

  return {
    linear,
    jira,
    tracker,
    jiraKey,
    gitlab,
    azuredevops,
    isPr,
    githubKind,
    gitlabKind,
    azureDevOpsKind,
    details,
    loading,
    error,
    panelMaxAge,
    diffWanted,
    fullFile,
    prDiff,
    diffLoading,
    diffError,
  };
}
