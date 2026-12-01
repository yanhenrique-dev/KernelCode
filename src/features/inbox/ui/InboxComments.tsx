import { LoaderCircle } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { InboxProvider } from "../model/githubTasks";

export type { InboxReplyTarget } from "../model/inboxReply";
import type { InboxReplyTarget } from "../model/inboxReply";
import {
  countThreadComments,
  type InboxThread,
} from "./InboxCommentsActivity";
import { InboxCommentCard } from "./InboxCommentCard";
import { InboxActivityTimeline } from "./InboxCommentTimeline";

export { activityTimeline } from "./InboxCommentsActivity";
export { InboxCommentForm } from "./InboxCommentForm";

type Props = {
  thread: InboxThread | null;
  loading: boolean;
  error: string | null;
  cwd: string;
  provider: InboxProvider;
  replyMode?: "thread" | "parent";
  onReply?: (target: InboxReplyTarget) => void;
};

export function InboxComments({
  thread,
  loading,
  error,
  cwd,
  provider,
  replyMode,
  onReply,
}: Props) {
  const { t } = useLocale();
  const commitCount = thread?.commits?.length ?? 0;
  if (
    thread &&
    thread.comments.length === 0 &&
    commitCount === 0 &&
    !thread.truncated
  ) {
    if (loading) return <CommentsPending />;
    return null;
  }
  if (!thread) {
    if (error) {
      return (
        <p role="alert" className="text-[12px] text-content/45">
          {error}
        </p>
      );
    }
    if (loading) return <CommentsPending />;
    return null;
  }

  const count = countThreadComments(thread);
  const label = t(
    count === 1 ? "inbox.comments.one" : "inbox.comments.other",
    { count },
  );
  const commitLabel = t(
    commitCount === 1 ? "inbox.comments.commits_one" : "inbox.comments.commits_other",
    { count: commitCount },
  );
  const moreOn =
    provider === "linear"
      ? "Linear"
      : provider === "jira"
        ? "Jira"
        : provider === "gitlab"
          ? "GitLab"
          : provider === "azuredevops"
            ? "ADO"
            : "GitHub";

  return (
    <section className="flex flex-col gap-3 border-t border-stroke pt-5">
      <div className="flex items-center gap-2 text-[12px] text-content/50">
        {thread.commits ? (
          <>
            <h2 className="text-content/70">{t("inbox.comments.activity")}</h2>
            <span>
              {label}
              {commitCount > 0 ? ` · ${commitLabel}` : ""}
            </span>
          </>
        ) : (
          <h2 className="text-content/70">{label}</h2>
        )}
        {thread.truncated ? (
          <span>{t("inbox.comments.latest", { provider: moreOn })}</span>
        ) : null}
        {loading ? (
          <LoaderCircle
            className="size-3 animate-spin motion-reduce:animate-none text-content/35"
            strokeWidth={1.75}
          />
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-content/45">
          {error}
        </p>
      ) : null}
      {thread.commits ? (
        <InboxActivityTimeline
          thread={thread}
          cwd={cwd}
          provider={provider}
          replyMode={replyMode}
          onReply={onReply}
        />
      ) : (
        <ol className="flex flex-col gap-2">
          {thread.comments.map((comment) => (
            <li key={comment.id}>
              <InboxCommentCard
                comment={comment}
                cwd={cwd}
                provider={provider}
                replyMode={replyMode}
                onReply={onReply}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function CommentsPending() {
  const { t } = useLocale();
  return (
    <div className="flex items-center gap-2 border-t border-stroke pt-5 text-[12px] text-content/45">
      <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.75} />
      {t("inbox.comments.loading")}
    </div>
  );
}
