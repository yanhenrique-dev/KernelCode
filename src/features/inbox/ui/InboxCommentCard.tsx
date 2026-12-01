import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  formatRelativeTime,
  githubReviewStateLabel,
  inboxPersonAvatarUrl,
  type InboxProvider,
} from "../model/githubTasks";
import { openUrl } from "../data/openInboxUrl";
import type { InboxReplyTarget } from "../model/inboxReply";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import type { InboxComment } from "./InboxCommentsActivity";

const CLAMPED_BODY_PX = 180;

export function InboxCommentCard({
  comment,
  cwd,
  provider,
  nested = false,
  timeline = false,
  replyMode,
  onReply,
}: {
  comment: InboxComment;
  cwd: string;
  provider: InboxProvider;
  nested?: boolean;
  /** The rail already shows the avatar, and long bodies start clamped. */
  timeline?: boolean;
  replyMode?: "thread" | "parent";
  onReply?: (target: InboxReplyTarget) => void;
}) {
  const { t } = useLocale();
  const time = formatRelativeTime(comment.createdAt);
  const review = githubReviewStateLabel(comment.state, t);
  const location = commentLocation(comment);
  const resolvedText = comment.resolved ? t("inbox.comments.resolved") : "";
  const meta = [
    review,
    location,
    resolvedText,
    time,
  ].filter((part) => part.length > 0);
  const resolvedIndex = resolvedText.length > 0 ? meta.indexOf(resolvedText) : -1;
  const hasBody = comment.body.trim().length > 0;
  const hasReplies = !nested && comment.replies.length > 0;
  const canReply =
    onReply != null &&
    (replyMode === "parent" ||
      (replyMode === "thread" && (comment.threadId ?? "").trim().length > 0));

  const inner = (
    <>
      <header
        className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-content/50 ${
          nested ? "" : timeline ? "min-h-9 px-3 py-1.5" : "px-3 py-2"
        } ${!nested && (hasBody || hasReplies) ? "border-b border-stroke" : ""}`}
      >
        <InboxCommentPerson
          avatar={!timeline}
          name={comment.author || "ghost"}
          avatarUrl={inboxPersonAvatarUrl(
            provider,
            comment.author,
            comment.authorAvatarUrl,
          )}
        />
        {meta.map((part, index) => (
          <span
            key={`${part}-${index}`}
            className="flex min-w-0 items-center gap-2"
          >
            <span aria-hidden>·</span>
            {comment.url && part === time ? (
              <button
                type="button"
                title={
                  provider === "linear"
                    ? t("inbox.detail.open_linear")
                    : provider === "jira"
                      ? t("inbox.detail.open_jira")
                      : provider === "gitlab"
                        ? t("inbox.detail.open_gitlab")
                        : provider === "azuredevops"
                          ? t("inbox.detail.open_ado")
                          : t("inbox.detail.open_github")
                }
                onClick={() => void openUrl(comment.url)}
                className="hover:text-content"
              >
                {part}
              </button>
            ) : (
              <span
                className={
                  comment.state === "APPROVED"
                    ? "text-emerald-400/90"
                    : comment.state === "CHANGES_REQUESTED"
                      ? "text-rose-400/90"
                      : comment.resolved && index === resolvedIndex
                        ? "text-emerald-400/80"
                        : "min-w-0 truncate"
                }
              >
                {part}
              </span>
            )}
          </span>
        ))}
        {canReply ? (
          <span className="flex items-center gap-2">
            <span aria-hidden>·</span>
            <button
              type="button"
              onClick={() =>
                onReply({
                  id: comment.id,
                  author: comment.author || "ghost",
                  threadId: (comment.threadId ?? "").trim(),
                })
              }
              className="hover:text-content"
            >
              {t("inbox.comments.reply")}
            </button>
          </span>
        ) : null}
      </header>
      {hasBody ? (
        <div className={nested ? "mt-2" : "px-3 py-2.5"}>
          {timeline ? (
            <CollapsibleBody>
              <AgentMarkdown
                className="inbox-comment-md"
                text={comment.body}
                cwd={cwd}
                allowRemoteMedia
              />
            </CollapsibleBody>
          ) : (
            <AgentMarkdown
              className="inbox-comment-md"
              text={comment.body}
              cwd={cwd}
              allowRemoteMedia
            />
          )}
        </div>
      ) : null}
      {hasReplies ? (
        <div className="border-t border-stroke px-3">
          {comment.replies.map((reply, index) => (
            <div
              key={reply.id}
              className={`py-2.5 ${index > 0 ? "border-t border-stroke" : ""}`}
            >
              <InboxCommentCard
                comment={reply}
                cwd={cwd}
                provider={provider}
                nested
                replyMode={replyMode}
                onReply={onReply}
              />
            </div>
          ))}
        </div>
      ) : null}
    </>
  );

  if (nested) return <article>{inner}</article>;
  return (
    <article className="overflow-hidden rounded-md border border-content/10 bg-content/5">
      {inner}
    </article>
  );
}

/** Bot reviews and long write-ups start clamped so the timeline stays scannable. */
function CollapsibleBody({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const inner = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    // A little slack so a body barely over the limit just shows in full.
    const measure = () => setOverflows(el.scrollHeight > CLAMPED_BODY_PX + 48);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const clamped = overflows && !expanded;
  return (
    <>
      <div
        style={clamped ? { maxHeight: CLAMPED_BODY_PX } : undefined}
        className={
          clamped
            ? "overflow-hidden [mask-image:linear-gradient(to_bottom,black_60%,transparent)]"
            : ""
        }
      >
        <div ref={inner}>{children}</div>
      </div>
      {overflows ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="mt-1.5 text-[12px] text-content/50 hover:text-content"
        >
          {expanded
            ? t("transcript.show_less")
            : t("transcript.show_more")}
        </button>
      ) : null}
    </>
  );
}

function commentLocation(comment: InboxComment): string {
  const path = comment.path.trim();
  if (!path) return "";
  if (comment.line && comment.line > 0) return `${path}:${comment.line}`;
  return path;
}

function InboxCommentPerson({
  name,
  avatarUrl,
  avatar = true,
}: {
  name: string;
  avatarUrl: string;
  avatar?: boolean;
}) {
  if (!avatar) {
    return (
      <span className="min-w-0 truncate font-medium text-content">{name}</span>
    );
  }
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <InboxAvatar name={name} avatarUrl={avatarUrl} />
      <span className="min-w-0 truncate font-medium text-content">{name}</span>
    </span>
  );
}

export function InboxAvatar({
  name,
  avatarUrl,
}: {
  name: string;
  avatarUrl: string;
}) {
  const [failed, setFailed] = useState(!avatarUrl);
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  useEffect(() => {
    setFailed(!avatarUrl);
  }, [avatarUrl]);

  return avatarUrl && !failed ? (
    <img
      src={avatarUrl}
      alt=""
      width={20}
      height={20}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailed(true)}
      className="size-5 shrink-0 rounded-full bg-content/10 object-cover"
    />
  ) : (
    <span
      aria-hidden
      className="grid size-5 shrink-0 place-items-center rounded-full bg-content/12 text-[10px] font-medium text-content/55"
    >
      {initial}
    </span>
  );
}
