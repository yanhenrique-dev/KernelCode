import { useEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  ChevronDown,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  LoaderCircle,
} from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";
import {
  githubPrActionCopy,
  githubPrMergeOptions as GITHUB_PR_MERGE_OPTIONS,
  PR_ACTION_PRESS,
} from "../model/githubPrActionCopy";
import {
  githubCanWrite,
  githubPrAction,
  githubRepoPermission,
  type GithubPrAction,
  type GithubViewerPermission,
  type InboxItem,
} from "../model/githubTasks";
import { ACTION_OUTLINE } from "./InboxActionStyles";

type GithubPrMergeAction = Extract<
  GithubPrAction,
  "merge" | "squash" | "rebase"
>;

export function GithubPrActions({
  item,
  baseRef,
  headRef,
  onChange,
}: {
  item: InboxItem;
  baseRef: string;
  headRef: string;
  onChange?: (item: InboxItem) => void;
}) {
  const { t } = useLocale();
  const mergeGroup = useRef<HTMLDivElement>(null);
  const [permission, setPermission] = useState<
    GithubViewerPermission | null | undefined
  >(undefined);
  const [mergeAction, setMergeAction] = useState<GithubPrMergeAction>("merge");
  const [mergeActive, setMergeActive] = useState(0);
  const [mergeMenuOpen, setMergeMenuOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    action: GithubPrAction;
    anchor: HTMLElement;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setPermission(undefined);
    void githubRepoPermission(item.projectPath, item.repo).then(
      (next) => {
        // While the answer is pending the destructive controls stay hidden:
        // a read-only repo must never flash a merge button first.
        if (alive) setPermission(next);
      },
      () => {
        // A failed permission check leaves the controls hidden, as while pending.
      },
    );
    return () => {
      alive = false;
    };
  }, [item.projectPath, item.repo]);
  const state = item.state.trim().toLowerCase();
  const mergeOptions = GITHUB_PR_MERGE_OPTIONS();
  const selectedMerge =
    mergeOptions.find((option) => option.action === mergeAction) ??
    mergeOptions[0];
  useEffect(() => {
    if (!mergeMenuOpen) return;
    setMergeActive(
      Math.max(
        0,
        mergeOptions.findIndex((option) => option.action === mergeAction),
      ),
    );
    // The options are rebuilt with the locale; the action list is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergeAction, mergeMenuOpen]);

  const askToRun = (action: GithubPrAction, anchor: HTMLElement) => {
    setMergeMenuOpen(false);
    setActionError(null);
    setNotice(null);
    setConfirmation({ action, anchor });
  };

  const dismissConfirmation = () => {
    if (busy) return;
    setConfirmation(null);
    setActionError(null);
  };

  const runAction = async () => {
    if (!confirmation || busy) return;
    const action = confirmation.action;
    setBusy(true);
    setActionError(null);
    try {
      const next = await githubPrAction(
        item.projectPath,
        item.repo,
        item.number,
        action,
      );
      setConfirmation(null);
      setNotice(
        (action === "merge" || action === "squash" || action === "rebase") &&
          next.state.trim().toLowerCase() !== "merged"
          ? t("inbox.pr.notice_queued")
          : null,
      );
      onChange?.({
        ...item,
        ...next,
        projectPath: item.projectPath,
        provider: "github",
      });
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const confirmCopy = confirmation
    ? githubPrActionCopy(t, confirmation.action, baseRef, headRef)
    : null;
  // Draft, close/reopen and merge all need push access to the repository.
  // Hiding the controls on a read-only checkout is better than letting the
  // user fill a confirmation only for GitHub to reject it.
  if (permission === undefined || !githubCanWrite(permission)) return null;
  const stateButton = `${ACTION_OUTLINE} ${PR_ACTION_PRESS} disabled:cursor-default disabled:opacity-40`;

  return (
    <>
      {state === "open" && !item.draft ? (
        <div
          ref={mergeGroup}
          role="group"
          aria-label={t("inbox.pr.group")}
          className="inline-flex h-7 overflow-hidden rounded-md bg-content text-background-base"
        >
          <button
            type="button"
            disabled={busy}
            onClick={(event) => askToRun(mergeAction, event.currentTarget)}
            className={`inline-flex items-center gap-1.5 px-3 text-[12px] font-medium hover:bg-background-base/10 disabled:cursor-default disabled:opacity-40 ${PR_ACTION_PRESS}`}
          >
            <GitMerge className="size-3.5" strokeWidth={1.75} />
            {selectedMerge?.action === "merge"
              ? t("inbox.pr.group")
              : selectedMerge?.label}
          </button>
          <button
            type="button"
            title={t("inbox.pr.options")}
            aria-label={t("inbox.pr.options")}
            aria-haspopup="menu"
            aria-expanded={mergeMenuOpen}
            disabled={busy}
            onClick={() => setMergeMenuOpen((open) => !open)}
            className={`grid w-7 place-items-center border-l border-background-base/20 hover:bg-background-base/10 disabled:cursor-default disabled:opacity-40 ${PR_ACTION_PRESS}`}
          >
            <ChevronDown className="size-3" strokeWidth={1.75} />
          </button>
        </div>
      ) : null}
      {state === "open" && item.draft ? (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => askToRun("ready", event.currentTarget)}
          className={stateButton}
        >
          <GitPullRequest className="size-3.5" strokeWidth={1.75} />
          {t("inbox.pr.ready")}
        </button>
      ) : null}
      {state === "open" && !item.draft ? (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => askToRun("draft", event.currentTarget)}
          className={stateButton}
        >
          <GitPullRequestDraft className="size-3.5" strokeWidth={1.75} />
          {t("inbox.pr.to_draft")}
        </button>
      ) : null}
      {state === "open" ? (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => askToRun("close", event.currentTarget)}
          className={`${stateButton} hover:text-rose-400`}
        >
          <GitPullRequestClosed className="size-3.5" strokeWidth={1.75} />
          {t("inbox.pr.close")}
        </button>
      ) : null}
      {state === "closed" ? (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => askToRun("reopen", event.currentTarget)}
          className={stateButton}
        >
          <GitPullRequest className="size-3.5" strokeWidth={1.75} />
          {t("inbox.pr.reopen")}
        </button>
      ) : null}
      <span role="status" className="text-[11px] text-content/55">
        {notice}
      </span>
      <Popover
        open={mergeMenuOpen && state === "open" && !item.draft}
        anchor={mergeGroup}
        gap={4}
        width={260}
        autoFocus
        onDismiss={() => setMergeMenuOpen(false)}
        role="menu"
        tabIndex={-1}
        aria-label={t("inbox.pr.method")}
        className="p-1"
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const direction = event.key === "ArrowDown" ? 1 : -1;
            setMergeActive(
              (index) =>
                (index + direction + mergeOptions.length) % mergeOptions.length,
            );
            return;
          }
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          const option = mergeOptions[mergeActive];
          if (!option) return;
          setMergeAction(option.action);
          setMergeMenuOpen(false);
        }}
      >
        <SlidingMenuList
          activeKey={String(mergeActive)}
          onActive={(index) => setMergeActive(index)}
          className="flex flex-col gap-1"
        >
          {mergeOptions.map((option, index) => (
            <button
              key={option.action}
              type="button"
              role="menuitemradio"
              aria-checked={option.action === mergeAction}
              data-menu-row={index}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setMergeAction(option.action);
                setMergeMenuOpen(false);
              }}
              className="relative z-10 flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-content/75"
            >
              <span
                aria-hidden
                className={`mt-1 size-1.5 shrink-0 rounded-full ${
                  option.action === mergeAction
                    ? "bg-emerald-400"
                    : "bg-content/20"
                }`}
              />
              <span className="min-w-0">
                <span className="block text-[12px] font-medium leading-tight text-content">
                  {option.label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-content/45">
                  {option.description}
                </span>
              </span>
            </button>
          ))}
        </SlidingMenuList>
      </Popover>
      <Popover
        open={confirmation != null && confirmCopy != null}
        anchor={confirmation?.anchor ?? null}
        gap={5}
        width={320}
        autoFocus
        onDismiss={busy ? undefined : dismissConfirmation}
        role="dialog"
        tabIndex={-1}
        aria-label={confirmCopy?.title}
        className="p-3"
      >
        {confirmation && confirmCopy ? (
          <>
            <div className="flex flex-col gap-1">
              <h2 className="text-[13px] font-medium text-content">
                {confirmCopy.title}
              </h2>
              <p className="text-[12px] leading-snug text-content/55">
                {confirmCopy.detail}
              </p>
            </div>
            {actionError ? (
              <p
                role="alert"
                className="mt-2 break-words text-[11px] leading-snug text-rose-400"
              >
                {actionError}
              </p>
            ) : null}
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={dismissConfirmation}
                className={`h-7 rounded-md px-3 text-[12px] text-content/65 hover:bg-content/8 hover:text-content disabled:cursor-default disabled:opacity-40 ${PR_ACTION_PRESS}`}
              >
                {t("settings.common.cancel")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction()}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[12px] font-medium disabled:cursor-default disabled:opacity-60 ${
                  confirmation.action === "close"
                    ? "bg-rose-500/20 text-rose-700 hover:bg-rose-500/30 dark:text-rose-300"
                    : confirmation.action === "merge" ||
                        confirmation.action === "squash" ||
                        confirmation.action === "rebase"
                      ? "bg-emerald-500/20 text-emerald-700 hover:bg-emerald-500/30 dark:text-emerald-300"
                      : "bg-content text-background-base hover:bg-content/80"
                } ${PR_ACTION_PRESS}`}
              >
                {busy ? (
                  <LoaderCircle
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    strokeWidth={1.75}
                  />
                ) : null}
                {busy ? confirmCopy.progress : confirmCopy.confirm}
              </button>
            </div>
          </>
        ) : null}
      </Popover>
    </>
  );
}
