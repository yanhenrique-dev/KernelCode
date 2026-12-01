import { useState } from "react";
import { useGithubPrChecks } from "../hooks/useGithubPrChecks";
import { useInboxDetailData } from "../hooks/useInboxDetailData";
import { useInboxThread } from "../hooks/useInboxThread";
import {
  githubReviewDecisionLabel,
  gitlabAttentionLabel,
  inboxItemStatus,
  type InboxItem,
} from "../model/githubTasks";
import {
  inboxStatusLabel,
  inboxStatusMark,
} from "../model/inboxStatusMark";
import { projectName } from "../../../shared/lib/paths";
import { useLocale } from "../../../shared/lib/locale";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { summarizePrChecks } from "../model/githubPrChecks";
import { sameProjectPath } from "../../projects/model/recents";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import type { InboxProjectOption } from "./InboxPresentation";
import type { CiRepairProps } from "./LinkedWorkItemPanel";
import { InboxDetailHeader } from "./InboxDetailHeader";
import { InboxDetailIdentity } from "./InboxDetailIdentity";
import { InboxDetailContent, InboxDetailTabs } from "./InboxDetailSections";

export function InboxDetail({
  item,
  cwd,
  projects,
  revision,
  relatedSessions,
  mode = "inbox",
  visible = true,
  onDiscuss,
  onStart,
  repairSessions,
  onRepairChecks,
  onOpenSession,
  onItemChange,
}: {
  item: InboxItem;
  cwd: string;
  projects: InboxProjectOption[];
  revision: number;
  relatedSessions: readonly SessionSummary[];
  mode?: "inbox" | "panel";
  visible?: boolean;
  onDiscuss?: () => void;
  onStart?: (item: InboxItem, body?: string) => void | Promise<void>;
  repairSessions?: CiRepairProps["repairSessions"];
  onRepairChecks?: CiRepairProps["onRepairChecks"];
  onOpenSession?: (sessionId: string) => void | Promise<void>;
  onItemChange?: (item: InboxItem) => void;
}) {
  const { t } = useLocale();
  const detailLock = useLockOverscroll<HTMLDivElement>();
  const panel = mode === "panel";
  const [tab, setTab] = useState<"summary" | "code" | "checks">("summary");
  const [diffMode, setDiffMode] = useState<"hunks" | "full">("hunks");
  const [diffFocusPath, setDiffFocusPath] = useState<string | undefined>();
  const {
    linear,
    jira,
    tracker,
    gitlab,
    azuredevops,
    isPr,
    githubKind,
    details,
    loading,
    error,
    panelMaxAge,
    fullFile,
    prDiff,
    diffLoading,
    diffError,
  } = useInboxDetailData({ item, panel, revision, tab, diffMode, t });
  const {
    thread,
    threadLoading,
    threadError,
    replyTo,
    setReplyTo,
    posting,
    postError,
    setPostError,
    postComment,
  } = useInboxThread({ item, panelMaxAge, revision, t });
  const externalActionLabel =
    item.kind === "pr"
      ? gitlab
        ? t("inbox.detail.review_gitlab")
        : azuredevops
          ? t("inbox.detail.review_ado")
          : t("inbox.detail.review_github")
      : linear
        ? t("inbox.detail.open_linear")
        : jira
          ? t("inbox.detail.open_jira")
          : gitlab
            ? t("inbox.detail.open_gitlab")
            : azuredevops
              ? t("inbox.detail.open_ado")
              : t("inbox.detail.open_github");
  const defaultProject =
    projects.find((project) => sameProjectPath(project.path, cwd))?.path ??
    projects[0]?.path ??
    cwd;
  const [startProject, setStartProject] = useState(defaultProject);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const chooseStartProject =
    tracker || ((gitlab || azuredevops) && !item.projectPath);
  const status = tracker
    ? item.state || inboxStatusLabel(inboxItemStatus(item), t)
    : inboxStatusLabel(inboxItemStatus(item), t);
  const statusMark = inboxStatusMark(item, t);

  const source = tracker
    ? item.teamName || item.repo
    : item.repo || projectName(item.projectPath);
  const attentionLabel =
    gitlab || azuredevops
      ? gitlabAttentionLabel(item.attentionReason ?? "", t)
      : "";
  const markdownCwd = chooseStartProject
    ? startProject || cwd
    : item.projectPath || cwd;
  const authorName = details?.author?.trim() ?? "";
  const extraAssignees = item.assignees.filter(
    (person) =>
      !authorName ||
      person.login.trim().toLowerCase() !== authorName.toLowerCase(),
  );
  const showAssignment =
    extraAssignees.length > 0 || item.assignees.length === 0;
  const reviewDecision =
    details?.reviewDecision?.trim() || thread?.reviewDecision?.trim() || "";
  const reviewLabel = githubReviewDecisionLabel(reviewDecision);
  const reviewClass =
    reviewDecision.toUpperCase() === "APPROVED"
      ? "text-emerald-400/90"
      : reviewDecision.toUpperCase() === "CHANGES_REQUESTED"
        ? "text-rose-400/90"
        : "text-content/50";
  const baseRef =
    details?.baseRefName?.trim() || thread?.baseRefName?.trim() || "";
  const headRef =
    details?.headRefName?.trim() || thread?.headRefName?.trim() || "";

  // Checks load as soon as a GitHub PR is open, whatever tab is active. The
  // panel passes revision 0, so its loads ride on mount and the identity key.
  const prChecksEnabled = githubKind === "pr";
  const prChecksView = useGithubPrChecks({
    cwd: item.projectPath || cwd,
    repo: item.repo,
    number: item.number,
    enabled: prChecksEnabled,
    open: isPr && item.state.trim().toLowerCase() === "open",
    poll: visible && tab === "checks",
    revision,
  });
  const prChecksOverall = prChecksEnabled
    ? summarizePrChecks(
        {
          loading: prChecksView.loading,
          error: prChecksView.error,
          checks: prChecksView.checks?.checks ?? null,
        },
        t,
      )
    : null;

  // The side panel reveals its overview in one piece rather than letting the
  // description, files and activity land and reshuffle one after another.
  const overviewSettling =
    panel && (loading || threadLoading || (isPr && diffLoading));

  const identityRow = (
    <InboxDetailIdentity
      item={item}
      panel={panel}
      gitlab={gitlab}
      status={status}
      statusMark={statusMark}
      attentionLabel={attentionLabel}
      source={source}
      externalActionLabel={externalActionLabel}
    />
  );

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      {panel ? identityRow : null}
      <div
        ref={panel ? detailLock : undefined}
        data-inbox-detail-scroll={panel ? "" : undefined}
        className={
          panel
            ? "min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
            : "contents"
        }
      >
        <div
          data-inbox-detail-header
          className={`relative border-b border-stroke ${
            panel ? "" : "z-10 shrink-0"
          }`}
        >
          <div
            className={`mx-auto flex w-full max-w-5xl flex-col ${
              panel ? "gap-2 px-4 pt-4" : "gap-2.5 px-8 pt-5"
            } ${isPr ? "" : panel ? "pb-4" : "pb-5"}`}
          >
            <InboxDetailHeader
              item={item}
              details={details}
              panel={panel}
              identityRow={identityRow}
              authorName={authorName}
              extraAssignees={extraAssignees}
              showAssignment={showAssignment}
              baseRef={baseRef}
              headRef={headRef}
              reviewLabel={reviewLabel}
              reviewClass={reviewClass}
              relatedSessions={relatedSessions}
              onOpenSession={onOpenSession}
              projects={projects}
              startProject={startProject}
              setStartProject={setStartProject}
              starting={starting}
              setStarting={setStarting}
              startError={startError}
              setStartError={setStartError}
              loading={loading}
              error={error}
              chooseStartProject={chooseStartProject}
              tracker={tracker}
              githubKind={githubKind}
              onStart={onStart}
              onItemChange={onItemChange}
              onDiscuss={onDiscuss}
              externalActionLabel={externalActionLabel}
            />
            {isPr ? (
              <InboxDetailTabs
                gitlab={gitlab}
                panel={panel}
                prDiff={prDiff}
                prChecksOverall={prChecksOverall}
                tab={tab}
                diffMode={diffMode}
                item={item}
                setTab={setTab}
                setDiffFocusPath={setDiffFocusPath}
                setDiffMode={setDiffMode}
              />
            ) : null}
          </div>
        </div>
        <InboxDetailContent
          detailLock={detailLock}
          panel={panel}
          item={item}
          tab={tab}
          isPr={isPr}
          diffLoading={diffLoading}
          diffError={diffError}
          prDiff={prDiff}
          diffMode={diffMode}
          fullFile={fullFile}
          revision={revision}
          diffFocusPath={diffFocusPath}
          prChecksView={prChecksView}
          cwd={cwd}
          onRepairChecks={onRepairChecks}
          repairSessions={repairSessions}
          onOpenSession={onOpenSession}
          loading={loading}
          overviewSettling={overviewSettling}
          error={error}
          details={details}
          markdownCwd={markdownCwd}
          thread={thread}
          threadLoading={threadLoading}
          threadError={threadError}
          replyTo={replyTo}
          setReplyTo={setReplyTo}
          posting={posting}
          postError={postError}
          setPostError={setPostError}
          postComment={postComment}
          setDiffFocusPath={setDiffFocusPath}
          setTab={setTab}
          linear={linear}
          jira={jira}
          gitlab={gitlab}
          azuredevops={azuredevops}
        />
      </div>
    </div>
  );
}
