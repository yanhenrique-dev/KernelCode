import type { ComponentProps } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { LoaderCircle } from "../../../shared/ui/icons";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { sameProjectPath } from "../../projects/model/recents";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import type {
  GithubWorkItemDetails,
  GithubPrDiff,
  InboxItem,
} from "../model/githubTasks";
import type { GithubPrChecksView } from "../hooks/useGithubPrChecks";
import { InboxPrDiff } from "./InboxPrDiff";
import { InboxPrChecks, PrChecksTab } from "./InboxPrChecks";
import {
  InboxDescriptionSummary,
  InboxPrChangesGlance,
} from "./InboxPrOverview";
import { InboxComments, InboxCommentForm } from "./InboxComments";
import { InboxLabel } from "./InboxPresentation";
import { InboxDetailTab } from "./InboxListPresentation";

export function InboxDetailTabs({
  gitlab,
  panel,
  prDiff,
  prChecksOverall,
  tab,
  diffMode,
  item,
  setTab,
  setDiffFocusPath,
  setDiffMode,
}: {
  gitlab: boolean;
  panel: boolean;
  prDiff: GithubPrDiff | null;
  prChecksOverall: ComponentProps<typeof PrChecksTab>["overall"] | null;
  tab: "summary" | "code" | "checks";
  diffMode: "hunks" | "full";
  item: InboxItem;
  setTab: (tab: "summary" | "code" | "checks") => void;
  setDiffFocusPath: (path: string | undefined) => void;
  setDiffMode: (mode: "hunks" | "full") => void;
}) {
  const { t } = useLocale();
  return (
              <div className="flex h-9 items-stretch gap-4">
                <div
                  role="tablist"
                  aria-label={
                    gitlab
                      ? t("inbox.detail.sections_mr")
                      : t("inbox.detail.sections_pr")
                  }
                  className="flex items-stretch gap-4"
                >
                  <InboxDetailTab
                    label={t("inbox.detail.tab_summary")}
                    selected={tab === "summary"}
                    onSelect={() => setTab("summary")}
                  />
                  <InboxDetailTab
                    label={t("inbox.detail.tab_code")}
                    count={panel ? prDiff?.files.length : undefined}
                    selected={tab === "code"}
                    onSelect={() => {
                      setDiffFocusPath(undefined);
                      setTab("code");
                    }}
                  />
                  {prChecksOverall ? (
                    <PrChecksTab
                      overall={prChecksOverall}
                      selected={tab === "checks"}
                      onSelect={() => setTab("checks")}
                    />
                  ) : null}
                </div>
                {tab === "code" && (item.provider === "github" && item.kind === "pr") ? (
                  <div
                    role="group"
                    aria-label={t("inbox.detail.diff_context")}
                    className="ml-auto flex items-center self-center rounded-md border border-content/10 bg-content/[0.03] p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={diffMode === "hunks"}
                      onClick={() => setDiffMode("hunks")}
                      className={`rounded px-2.5 py-1 text-[11px] leading-none ${
                        diffMode === "hunks"
                          ? "bg-selection text-content"
                          : "text-content/45 hover:text-content/70"
                      }`}
                    >
                      {t("inbox.detail.hunks")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={diffMode === "full"}
                      onClick={() => setDiffMode("full")}
                      className={`rounded px-2.5 py-1 text-[11px] leading-none ${
                        diffMode === "full"
                          ? "bg-selection text-content"
                          : "text-content/45 hover:text-content/70"
                      }`}
                    >
                      {t("inbox.detail.full_file")}
                    </button>
                  </div>
                ) : null}
              </div>
  );
}

export function InboxDetailContent({
  detailLock,
  panel,
  item,
  tab,
  isPr,
  diffLoading,
  diffError,
  prDiff,
  diffMode,
  fullFile,
  revision,
  diffFocusPath,
  prChecksView,
  cwd,
  onRepairChecks,
  repairSessions,
  onOpenSession,
  loading,
  overviewSettling,
  error,
  details,
  markdownCwd,
  thread,
  threadLoading,
  threadError,
  replyTo,
  setReplyTo,
  posting,
  postError,
  setPostError,
  postComment,
  setDiffFocusPath,
  setTab,
  linear,
  jira,
  gitlab,
  azuredevops,
}: {
  detailLock: (el: HTMLDivElement | null) => void;
  panel: boolean;
  item: InboxItem;
  tab: "summary" | "code" | "checks";
  isPr: boolean;
  diffLoading: boolean;
  diffError: string | null;
  prDiff: GithubPrDiff | null;
  diffMode: "hunks" | "full";
  fullFile: boolean;
  revision: number;
  diffFocusPath: string | undefined;
  prChecksView: GithubPrChecksView;
  cwd: string;
  onRepairChecks?: import("./LinkedWorkItemPanel").CiRepairProps["onRepairChecks"];
  repairSessions?: readonly SessionSummary[];
  onOpenSession?: (sessionId: string) => void | Promise<void>;
  loading: boolean;
  overviewSettling: boolean;
  error: string | null;
  details: GithubWorkItemDetails | null;
  markdownCwd: string;
  thread: Parameters<typeof InboxComments>[0]["thread"];
  threadLoading: boolean;
  threadError: string | null;
  replyTo: Parameters<typeof InboxCommentForm>[0]["replyTo"];
  setReplyTo: (value: Parameters<typeof InboxCommentForm>[0]["replyTo"]) => void;
  posting: boolean;
  postError: string | null;
  setPostError: (value: string | null) => void;
  postComment: (body: string) => Promise<void>;
  setDiffFocusPath: (path: string | undefined) => void;
  setTab: (tab: "summary" | "code" | "checks") => void;
  linear: boolean;
  jira: boolean;
  gitlab: boolean;
  azuredevops: boolean;
}) {
  const { t } = useLocale();
  return (
        <div
          ref={panel ? undefined : detailLock}
          data-inbox-detail-scroll={panel ? undefined : ""}
          className={
            panel
              ? "min-w-0"
              : "min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
          }
        >
          <div
            className={`mx-auto flex w-full max-w-5xl flex-col ${
              panel ? "gap-6 px-4 py-5" : "gap-5 px-8 py-5"
            }`}
          >
            {item.labels.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {item.labels.map((label) => (
                  <InboxLabel key={label.name} label={label} />
                ))}
              </div>
            ) : null}
            {isPr && tab === "code" ? (
              diffLoading ? (
                <div className="flex justify-center py-10 text-content/40">
                  <LoaderCircle
                    className="size-4 animate-spin motion-reduce:animate-none"
                    strokeWidth={1.75}
                  />
                </div>
              ) : diffError ? (
                <p role="alert" className="text-[13px] text-content/50">
                  {diffError}
                </p>
              ) : prDiff ? (
                <InboxPrDiff
                  key={`${item.projectPath}:${item.number}:${revision}:${diffMode}`}
                  diff={prDiff}
                  fullFile={fullFile}
                  focusPath={diffFocusPath}
                />
              ) : (
                <p className="text-[13px] text-content/45">
                  {t("git.diff.none")}
                </p>
              )
            ) : isPr && tab === "checks" ? (
              <InboxPrChecks
                view={prChecksView}
                onRefresh={prChecksView.refresh}
                cwd={item.projectPath || cwd}
                repo={item.repo}
                repair={
                  onRepairChecks &&
                  item.provider === "github" &&
                  item.projectPath
                    ? {
                        number: item.number,
                        onOpenSession,
                        sessions: (repairSessions ?? []).filter(
                          (session) =>
                            !session.archived &&
                            !session.orchestrationLeadId &&
                            sameProjectPath(session.cwd, item.projectPath),
                        ),
                        onStart: (request, sessionId) =>
                          onRepairChecks(item, request, sessionId),
                      }
                    : undefined
                }
              />
            ) : loading || overviewSettling ? (
              <div className="flex justify-center py-10 text-content/40">
                <LoaderCircle
                  className="size-4 animate-spin motion-reduce:animate-none"
                  strokeWidth={1.75}
                />
              </div>
            ) : error ? (
              <p role="alert" className="text-[13px] text-content/50">
                {error}
              </p>
            ) : (
              <>
                {panel ? (
                  <InboxDescriptionSummary
                    body={details?.body ?? ""}
                    cwd={markdownCwd}
                  />
                ) : details?.body.trim() ? (
                  <AgentMarkdown
                    text={details.body}
                    cwd={markdownCwd}
                    allowRemoteMedia
                  />
                ) : (
                  <p className="text-[13px] text-content/45">
                    {t("notes.list.no_description")}
                  </p>
                )}
                {panel && isPr ? (
                  <InboxPrChangesGlance
                    diff={prDiff}
                    loading={diffLoading}
                    error={diffError}
                    onOpenFile={(path) => {
                      setDiffFocusPath(path);
                      setTab("code");
                    }}
                  />
                ) : null}
                <InboxComments
                  thread={thread}
                  loading={threadLoading}
                  error={threadError}
                  cwd={markdownCwd}
                  provider={item.provider}
                  replyMode={
                    linear
                      ? "parent"
                      : jira || gitlab || azuredevops
                        ? undefined
                        : "thread"
                  }
                  onReply={setReplyTo}
                />
                <InboxCommentForm
                  replyTo={replyTo}
                  posting={posting}
                  error={postError}
                  onCancelReply={() => {
                    setReplyTo(null);
                    setPostError(null);
                  }}
                  onSubmit={postComment}
                />
              </>
            )}
          </div>
        </div>
  );
}