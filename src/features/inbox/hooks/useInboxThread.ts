import { useEffect, useState } from "react";
import type { Translate } from "../../../shared/lib/locale";
import {
  azureDevOpsWorkItemComment,
  azureDevOpsWorkItemThread,
  peekAzureDevOpsWorkItemThread,
  type AzureDevOpsWorkItemThread,
} from "../model/azureDevOps";
import {
  githubWorkItemComment,
  githubWorkItemThread,
  peekGithubWorkItemThread,
  type GithubWorkItemThread,
  type InboxItem,
} from "../model/githubTasks";
import {
  gitlabWorkItemComment,
  gitlabWorkItemThread,
  peekGitlabWorkItemThread,
  type GitlabWorkItemThread,
} from "../model/gitlab";
import {
  jiraIssueComment,
  jiraIssueThread,
  peekJiraIssueThread,
  type JiraIssueThread,
} from "../model/jira";
import {
  linearIssueComment,
  linearIssueThread,
  peekLinearIssueThread,
  type LinearIssueThread,
} from "../model/linear";
import type { InboxReplyTarget } from "../model/inboxReply";

export function useInboxThread({
  item,
  panelMaxAge,
  revision,
  t,
}: {
  item: InboxItem;
  panelMaxAge?: number;
  revision: number;
  t: Translate;
}) {
  const linear = item.provider === "linear";
  const jira = item.provider === "jira";
  const jiraKey = jira ? (item.identifier ?? "") : "";
  const gitlab = item.provider === "gitlab";
  const azuredevops = item.provider === "azuredevops";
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

  const cachedThread = linear
    ? peekLinearIssueThread(item.id ?? "")
    : jira
      ? peekJiraIssueThread(jiraKey)
      : gitlabKind
        ? peekGitlabWorkItemThread(item.repo, gitlabKind, item.number)
        : azureDevOpsKind
          ? peekAzureDevOpsWorkItemThread(
              item.repo,
              azureDevOpsKind,
              item.number,
            )
          : githubKind
            ? peekGithubWorkItemThread(item.repo, githubKind, item.number)
            : null;
  const [thread, setThread] = useState<
    | GithubWorkItemThread
    | LinearIssueThread
    | JiraIssueThread
    | GitlabWorkItemThread
    | AzureDevOpsWorkItemThread
    | null
  >(cachedThread);
  const [threadLoading, setThreadLoading] = useState(cachedThread == null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<InboxReplyTarget | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (linear) {
      const id = item.id ?? "";
      const cachedThread = peekLinearIssueThread(id);
      if (cachedThread) {
        setThread(cachedThread);
        setThreadLoading(false);
        setThreadError(null);
      } else {
        setThreadLoading(true);
        setThreadError(null);
        setThread(null);
      }
      void linearIssueThread(id)
        .then((next) => {
          if (cancelled) return;
          setThread(next);
          setThreadError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (cachedThread) return;
          setThreadError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!cancelled) setThreadLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (jira) {
      const cachedThread = peekJiraIssueThread(jiraKey);
      if (cachedThread) {
        setThread(cachedThread);
        setThreadLoading(false);
        setThreadError(null);
      } else {
        setThreadLoading(true);
        setThreadError(null);
        setThread(null);
      }
      void jiraIssueThread(jiraKey)
        .then((next) => {
          if (cancelled) return;
          setThread(next);
          setThreadError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (cachedThread) return;
          setThreadError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!cancelled) setThreadLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (gitlabKind) {
      const cachedThread = peekGitlabWorkItemThread(
        item.repo,
        gitlabKind,
        item.number,
      );
      if (cachedThread) {
        setThread(cachedThread);
        setThreadLoading(false);
        setThreadError(null);
      } else {
        setThreadLoading(true);
        setThreadError(null);
        setThread(null);
      }
      void gitlabWorkItemThread(item.repo, gitlabKind, item.number)
        .then((next) => {
          if (cancelled) return;
          setThread(next);
          setThreadError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (cachedThread) return;
          setThreadError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!cancelled) setThreadLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (azureDevOpsKind) {
      const cachedThread = peekAzureDevOpsWorkItemThread(
        item.repo,
        azureDevOpsKind,
        item.number,
      );
      if (cachedThread) {
        setThread(cachedThread);
        setThreadLoading(false);
        setThreadError(null);
      } else {
        setThreadLoading(true);
        setThreadError(null);
        setThread(null);
      }
      void azureDevOpsWorkItemThread(item.repo, azureDevOpsKind, item.number)
        .then((next) => {
          if (cancelled) return;
          setThread(next);
          setThreadError(null);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (cachedThread) return;
          setThreadError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!cancelled) setThreadLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (!githubKind) return;
    const cachedThread = peekGithubWorkItemThread(
      item.repo,
      githubKind,
      item.number,
    );
    if (cachedThread) {
      setThread(cachedThread);
      setThreadLoading(false);
      setThreadError(null);
    } else {
      setThreadLoading(true);
      setThreadError(null);
      setThread(null);
    }
    void githubWorkItemThread(
      item.projectPath,
      item.repo,
      githubKind,
      item.number,
      { maxAgeMs: panelMaxAge },
    )
      .then((next) => {
        if (cancelled) return;
        setThread(next);
        setThreadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (cachedThread) return;
        setThreadError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setThreadLoading(false);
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
  ]);

  const postComment = async (body: string) => {
    setPosting(true);
    setPostError(null);
    try {
      if (linear) {
        const id = item.id ?? "";
        await linearIssueComment(id, body, { parentId: replyTo?.id });
        setReplyTo(null);
        try {
          setThread(await linearIssueThread(id, { force: true }));
        } catch (err: unknown) {
          setPostError(err instanceof Error ? err.message : String(err));
        }
        return;
      }
      if (jira) {
        await jiraIssueComment({ id: item.id ?? "", key: jiraKey }, body);
        setReplyTo(null);
        try {
          setThread(await jiraIssueThread(jiraKey, { force: true }));
        } catch (err: unknown) {
          setPostError(err instanceof Error ? err.message : String(err));
        }
        return;
      }
      if (gitlabKind) {
        await gitlabWorkItemComment(item.repo, gitlabKind, item.number, body);
        setReplyTo(null);
        try {
          setThread(
            await gitlabWorkItemThread(item.repo, gitlabKind, item.number, {
              force: true,
            }),
          );
        } catch (err: unknown) {
          setPostError(err instanceof Error ? err.message : String(err));
        }
        return;
      }
      if (azureDevOpsKind) {
        await azureDevOpsWorkItemComment(
          item.repo,
          azureDevOpsKind,
          item.number,
          body,
        );
        setReplyTo(null);
        try {
          setThread(
            await azureDevOpsWorkItemThread(
              item.repo,
              azureDevOpsKind,
              item.number,
              {
                force: true,
              },
            ),
          );
        } catch (err: unknown) {
          setPostError(err instanceof Error ? err.message : String(err));
        }
        return;
      }
      if (!githubKind) throw new Error(t("inbox.detail.unknown"));
      await githubWorkItemComment(
        item.projectPath,
        item.repo,
        githubKind,
        item.number,
        body,
        { inReplyTo: replyTo?.threadId },
      );
      setReplyTo(null);
      try {
        setThread(
          await githubWorkItemThread(
            item.projectPath,
            item.repo,
            githubKind,
            item.number,
            {
              force: true,
            },
          ),
        );
      } catch (err: unknown) {
        setPostError(err instanceof Error ? err.message : String(err));
      }
    } catch (err: unknown) {
      setPostError(err instanceof Error ? err.message : String(err));
      throw err;
    } finally {
      setPosting(false);
    }
  };

  return {
    thread,
    threadLoading,
    threadError,
    replyTo,
    setReplyTo,
    posting,
    postError,
    setPostError,
    postComment,
  };
}
