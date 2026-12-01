import {
  CheckCircle,
  CircleX,
  MessageSquare,
} from "../../../shared/ui/icons";
import {
  formatRelativeTime,
  inboxPersonAvatarUrl,
  type InboxProvider,
} from "../model/githubTasks";
import { openUrl } from "../data/openInboxUrl";
import { useLocale } from "../../../shared/lib/locale";
import type { InboxReplyTarget } from "../model/inboxReply";
import {
  activityTimeline,
  isReviewEvent,
  timelineItems,
  type InboxComment,
  type InboxCommit,
  type InboxThread,
} from "./InboxCommentsActivity";
import { InboxAvatar, InboxCommentCard } from "./InboxCommentCard";
import {
  TIMELINE_GAP,
  TimelineEventLine,
  TimelineStop,
} from "./InboxCommentRail";

function InboxTimelineComment({
  comment,
  cwd,
  provider,
  replyMode,
  onReply,
  first,
  last,
}: {
  comment: InboxComment;
  cwd: string;
  provider: InboxProvider;
  replyMode?: "thread" | "parent";
  onReply?: (target: InboxReplyTarget) => void;
  first: boolean;
  last: boolean;
}) {
  const author = comment.author || "ghost";
  const state = comment.state.trim().toUpperCase();
  const { t } = useLocale();
  if (isReviewEvent(comment)) {
    const time = formatRelativeTime(comment.createdAt);
    const verb =
      state === "APPROVED"
        ? t("inbox.comments.verb_approved")
        : state === "CHANGES_REQUESTED"
          ? t("inbox.comments.verb_requested_changes")
          : state === "DISMISSED"
            ? t("inbox.comments.verb_review_dismissed")
            : t("inbox.comments.verb_reviewed");
    const Icon =
      state === "APPROVED"
        ? CheckCircle
        : state === "CHANGES_REQUESTED"
          ? CircleX
          : MessageSquare;
    return (
      <TimelineStop
        first={first}
        last={last}
        node={
          <Icon
            className={`size-4 ${
              state === "APPROVED"
                ? "text-emerald-400/90"
                : state === "CHANGES_REQUESTED"
                  ? "text-rose-400/90"
                  : "text-content/45"
            }`}
            strokeWidth={1.75}
          />
        }
      >
        <TimelineEventLine name={author} action={verb} time={time} />
      </TimelineStop>
    );
  }

  return (
    <TimelineStop
      first={first}
      last={last}
      card
      node={
        <InboxAvatar
          name={author}
          avatarUrl={inboxPersonAvatarUrl(
            provider,
            comment.author,
            comment.authorAvatarUrl,
          )}
        />
      }
    >
      <InboxCommentCard
        comment={comment}
        cwd={cwd}
        provider={provider}
        timeline
        replyMode={replyMode}
        onReply={onReply}
      />
    </TimelineStop>
  );
}

function InboxCommitRun({
  author,
  commits,
  provider,
  first,
  last,
}: {
  author: string;
  commits: InboxCommit[];
  provider: InboxProvider;
  first: boolean;
  last: boolean;
}) {
  const { t } = useLocale();
  const name = author || "ghost";
  const time = formatRelativeTime(commits[commits.length - 1].committedDate);
  return (
    <>
      <TimelineStop
        first={first}
        last={false}
        node={
          <InboxAvatar
            name={name}
            avatarUrl={inboxPersonAvatarUrl(provider, author)}
          />
        }
      >
        <TimelineEventLine
          name={name}
          action={commits.length === 1
            ? t("inbox.comments.added_one")
            : t("inbox.comments.added_other", { count: commits.length })}
          time={time}
        />
      </TimelineStop>
      {commits.map((commit, index) => (
        <InboxCommitStop
          key={commit.oid}
          commit={commit}
          last={last && index === commits.length - 1}
        />
      ))}
    </>
  );
}

function InboxCommitStop({
  commit,
  last,
}: {
  commit: InboxCommit;
  last: boolean;
}) {
  const { t } = useLocale();
  return (
    <li className="flex gap-3">
      {/* The rail runs through commit dots, so a push reads as one stretch. */}
      <div aria-hidden className="flex w-5 shrink-0 flex-col items-center">
        <span className="h-1.5 w-px shrink-0 bg-content/10" />
        <span className="size-2 shrink-0 rounded-full border-[1.5px] border-content/35" />
        {last ? null : <span className="w-px flex-1 bg-content/10" />}
      </div>
      <div className={`min-w-0 flex-1 ${last ? "" : TIMELINE_GAP}`}>
        <button
          type="button"
          title={commit.url ? t("inbox.comments.open_commit") : commit.messageHeadline}
          disabled={!commit.url}
          onClick={() => void openUrl(commit.url)}
          className="group flex h-5 w-full min-w-0 items-center gap-3 text-left text-[12px]"
        >
          <span className="min-w-0 flex-1 truncate text-content/70 group-hover:text-content group-disabled:text-content/70">
            {commit.messageHeadline}
          </span>
          <span className="shrink-0 font-mono text-[11px] text-content/35 group-hover:text-content/60">
            {commit.oid.slice(0, 7)}
          </span>
        </button>
      </div>
    </li>
  );
}

export function InboxActivityTimeline({
  thread,
  cwd,
  provider,
  replyMode,
  onReply,
}: {
  thread: InboxThread;
  cwd: string;
  provider: InboxProvider;
  replyMode?: "thread" | "parent";
  onReply?: (target: InboxReplyTarget) => void;
}) {
  const items = timelineItems(activityTimeline(thread));
  return (
    <ol className="flex flex-col">
      {items.map((item, index) =>
        item.kind === "commits" ? (
          <InboxCommitRun
            key={item.commits[0].oid}
            author={item.author}
            commits={item.commits}
            provider={provider}
            first={index === 0}
            last={index === items.length - 1}
          />
        ) : (
          <InboxTimelineComment
            key={item.comment.id}
            comment={item.comment}
            cwd={cwd}
            provider={provider}
            replyMode={replyMode}
            onReply={onReply}
            first={index === 0}
            last={index === items.length - 1}
          />
        ),
      )}
    </ol>
  );
}
