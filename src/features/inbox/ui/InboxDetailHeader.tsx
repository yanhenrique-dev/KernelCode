import type { ReactNode } from "react";
import { getIntlLocale, useLocale } from "../../../shared/lib/locale";
import {
  formatRelativeTime,
  inboxPersonAvatarUrl,
  type GithubWorkItemDetails,
  type InboxItem,
} from "../model/githubTasks";
import { sessionDisplayTitle } from "../../sessions/model/session";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import { openUrl } from "../data/openInboxUrl";
import { GithubPrActions } from "./InboxPrActions";
import { InboxPerson } from "./InboxPresentation";
import { InboxProjectPicker } from "./InboxPresentation";
import {
  ACTION_FILLED,
  ACTION_GHOST,
  ACTION_OUTLINE,
} from "./InboxActionStyles";
import type { InboxProjectOption } from "./InboxPresentation";
import {
  ExternalLink,
  GitCompare,
  MessageMultiple,
  MessageSquare,
} from "../../../shared/ui/icons";
import { CopyBranchNameButton } from "./InboxPresentation";

export function InboxDetailHeader({
  item,
  details,
  panel,
  identityRow,
  authorName,
  extraAssignees,
  showAssignment,
  baseRef,
  headRef,
  reviewLabel,
  reviewClass,
  relatedSessions,
  onOpenSession,
  projects,
  startProject,
  setStartProject,
  starting,
  setStarting,
  startError,
  setStartError,
  loading,
  error,
  chooseStartProject,
  tracker,
  githubKind,
  onStart,
  onItemChange,
  onDiscuss,
  externalActionLabel,
}: {
  item: InboxItem;
  details: GithubWorkItemDetails | null;
  panel: boolean;
  identityRow: ReactNode;
  authorName: string;
  extraAssignees: { login: string; avatarUrl?: string }[];
  showAssignment: boolean;
  baseRef: string;
  headRef: string;
  reviewLabel: string;
  reviewClass: string;
  relatedSessions: readonly SessionSummary[];
  onOpenSession?: (sessionId: string) => void | Promise<void>;
  projects: InboxProjectOption[];
  startProject: string;
  setStartProject: (value: string) => void;
  starting: boolean;
  setStarting: (value: boolean) => void;
  startError: string | null;
  setStartError: (value: string | null) => void;
  loading: boolean;
  error: string | null;
  chooseStartProject: boolean;
  tracker: boolean;
  githubKind: InboxItem["kind"] | null;
  onStart?: (item: InboxItem, body?: string) => void | Promise<void>;
  onItemChange?: (item: InboxItem) => void;
  onDiscuss?: () => void;
  externalActionLabel: string;
}) {
  const { t } = useLocale();
  return (
    <header className={`flex flex-col ${panel ? "gap-2" : "gap-2.5"}`}>
      {panel ? null : identityRow}
      <h1
        title={item.title}
        className={`line-clamp-2 font-semibold leading-tight text-content ${
          panel ? "text-[18px]" : "text-[20px]"
        }`}
      >
        {item.title}
      </h1>
      <div className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[12px] text-content/50">
        {authorName ? (
          <InboxPerson
            name={authorName}
            avatarUrl={inboxPersonAvatarUrl(
              item.provider,
              authorName,
              details?.authorAvatarUrl,
            )}
            size={16}
          />
        ) : null}
        {showAssignment ? (
          <>
            {authorName ? <span aria-hidden>·</span> : null}
            {extraAssignees.length > 0 ? (
              <span className="flex min-w-0 items-center gap-2 overflow-hidden">
                {extraAssignees.map((person) => (
                  <InboxPerson
                    key={person.login}
                    name={person.login}
                    avatarUrl={inboxPersonAvatarUrl(
                      item.provider,
                      person.login,
                      person.avatarUrl,
                    )}
                    size={16}
                  />
                ))}
              </span>
            ) : (
              <span>{t("inbox.detail.unassigned")}</span>
            )}
          </>
        ) : null}
        {item.createdAt && formatRelativeTime(item.createdAt) ? (
          <>
            <span aria-hidden>·</span>
            <time
              dateTime={item.createdAt}
              title={new Date(item.createdAt).toLocaleString(getIntlLocale())}
            >
              {t("inbox.detail.created_time", {
                time: formatRelativeTime(item.createdAt),
              })}
            </time>
          </>
        ) : null}
        {formatRelativeTime(item.updatedAt) ? (
          <>
            <span aria-hidden>·</span>
            <span>
              {t("inbox.detail.updated_time", {
                time: formatRelativeTime(item.updatedAt),
              })}
            </span>
          </>
        ) : null}
        {baseRef && headRef ? (
          <>
            <span aria-hidden>·</span>
            <span className="inline-flex min-w-0 items-center gap-1">
              <GitCompare
                className="size-3 shrink-0"
                strokeWidth={1.75}
              />
              <span className="min-w-0 truncate">
                {baseRef} ← {headRef}
              </span>
              <CopyBranchNameButton branch={headRef} />
            </span>
          </>
        ) : null}
        {reviewLabel ? (
          <>
            <span aria-hidden>·</span>
            <span className={reviewClass}>{reviewLabel}</span>
          </>
        ) : null}
      </div>
      {!panel && relatedSessions.length > 0 ? (
        <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
          <span className="mr-0.5 inline-flex shrink-0 items-center gap-1 text-[11px] text-content/45">
            <MessageMultiple className="size-3.5" strokeWidth={1.75} />
            {relatedSessions.length === 1
              ? t("inbox.detail.related_one")
              : t("inbox.detail.related_other")}
          </span>
          {relatedSessions.map((session) => {
            const title = sessionDisplayTitle(
              session.title,
              session.harness,
              t,
            );
            return (
              <button
                key={session.id}
                type="button"
                title={t("inbox.detail.open_thread", { title })}
                onClick={() => void onOpenSession?.(session.id)}
                className="inline-flex min-w-0 max-w-64 items-center gap-1 rounded-md bg-content/5 px-2 py-1 text-[11px] text-content/70 hover:bg-content/10 hover:text-content"
              >
                <span className="truncate">{title}</span>
                {session.archived ? (
                  <span className="shrink-0 text-content/40">
                    {t("inbox.detail.archived_badge")}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {onStart && item.kind !== "pr" ? (
          <>
            <button
              type="button"
              disabled={
                starting ||
                (chooseStartProject &&
                  (projects.length === 0 || !startProject || loading || !!error))
              }
              onClick={() => {
                if (starting) return;
                setStarting(true);
                setStartError(null);
                const next = chooseStartProject
                  ? { ...item, projectPath: startProject }
                  : item;
                void Promise.resolve(
                  onStart(next, tracker ? details?.body : undefined),
                )
                  .catch((err: unknown) => {
                    setStartError(
                      err instanceof Error ? err.message : String(err),
                    );
                  })
                  .finally(() => setStarting(false));
              }}
              className={`${ACTION_FILLED} disabled:cursor-default disabled:opacity-40`}
            >
              {starting
                ? t("inbox.detail.sending")
                : t("inbox.detail.send")}
            </button>
            {chooseStartProject ? (
              <InboxProjectPicker
                projects={projects}
                value={startProject}
                onChange={setStartProject}
              />
            ) : null}
          </>
        ) : null}
        {githubKind === "pr" ? (
          <GithubPrActions
            item={item}
            baseRef={baseRef}
            headRef={headRef}
            onChange={onItemChange}
          />
        ) : null}
        {onDiscuss ? (
          <button
            type="button"
            onClick={onDiscuss}
            className={ACTION_OUTLINE}
          >
            <MessageSquare className="size-3.5" strokeWidth={1.75} />{" "}
            {t("inbox.detail.ask")}
          </button>
        ) : null}
        {panel ? null : (
          <button
            type="button"
            title={
              item.url ? externalActionLabel : t("inbox.detail.no_link")
            }
            disabled={!item.url}
            onClick={() => void openUrl(item.url)}
            className={`${ACTION_GHOST} disabled:opacity-40`}
          >
            <ExternalLink className="size-3.5" strokeWidth={1.75} />
            {externalActionLabel}
          </button>
        )}
      </div>
      {startError ? (
        <p role="alert" className="text-[12px] text-red-400/90">
          {startError}
        </p>
      ) : null}
    </header>
  );
}
