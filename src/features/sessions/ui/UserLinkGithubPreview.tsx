import { useCallback, useEffect, useId, useRef, useState } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { CircleDot, GitPullRequest } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import type { GithubWorkItemLink, UserLink } from "../data/linkPreview";
import { UserLinkGithubCard } from "./UserLinkGithubCard";
import {
  githubWorkItem,
  githubWorkItemDetails,
  peekGithubWorkItem,
  peekGithubWorkItemDetails,
  type GithubWorkItem,
  type GithubWorkItemDetails,
} from "./UserLinkGithubModel";
import {
  openExternalLink,
  type UserLinkGithubLoadState,
} from "./UserLinkHelpers";

const HOVER_OPEN_DELAY_MS = 220;
const HOVER_CLOSE_DELAY_MS = 100;

function useGithubWorkItemPreview(
  workItem: GithubWorkItemLink,
  cwd?: string,
) {
  const anchor = useRef<HTMLAnchorElement>(null);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const mounted = useRef(true);
  const requestStarted = useRef(false);
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState<GithubWorkItem | null>(() =>
    peekGithubWorkItem(workItem.repo, workItem.kind, workItem.number),
  );
  const [details, setDetails] = useState<GithubWorkItemDetails | null>(() =>
    peekGithubWorkItemDetails(workItem.repo, workItem.kind, workItem.number),
  );
  const [loadState, setLoadState] = useState<UserLinkGithubLoadState>(
    item || details ? "ready" : "idle",
  );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (openTimer.current != null) window.clearTimeout(openTimer.current);
      if (closeTimer.current != null) window.clearTimeout(closeTimer.current);
    };
  }, []);

  const load = useCallback(() => {
    if (requestStarted.current) return;
    requestStarted.current = true;
    const cachedItem =
      item ?? peekGithubWorkItem(workItem.repo, workItem.kind, workItem.number);
    const cachedDetails =
      details ??
      peekGithubWorkItemDetails(workItem.repo, workItem.kind, workItem.number);
    if (!cachedItem || !cachedDetails) setLoadState("loading");

    void Promise.allSettled([
      cachedItem
        ? Promise.resolve(cachedItem)
        : githubWorkItem(
            cwd || ".",
            workItem.repo,
            workItem.kind,
            workItem.number,
          ),
      cachedDetails
        ? Promise.resolve(cachedDetails)
        : githubWorkItemDetails(
            cwd || ".",
            workItem.repo,
            workItem.kind,
            workItem.number,
          ),
    ]).then(([itemResult, detailsResult]) => {
      if (!mounted.current) return;
      if (itemResult.status === "fulfilled") setItem(itemResult.value);
      if (detailsResult.status === "fulfilled") {
        setDetails(detailsResult.value);
      }
      setLoadState(
        itemResult.status === "fulfilled" ||
          detailsResult.status === "fulfilled"
          ? "ready"
          : "unavailable",
      );
    });
  }, [cwd, details, item, workItem]);

  const clearOpenTimer = () => {
    if (openTimer.current == null) return;
    window.clearTimeout(openTimer.current);
    openTimer.current = null;
  };
  const clearCloseTimer = () => {
    if (closeTimer.current == null) return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const showNow = () => {
    clearOpenTimer();
    clearCloseTimer();
    setOpen(true);
    load();
  };
  const showAfterDelay = () => {
    clearCloseTimer();
    if (open || openTimer.current != null) return;
    openTimer.current = window.setTimeout(() => {
      openTimer.current = null;
      setOpen(true);
      load();
    }, HOVER_OPEN_DELAY_MS);
  };
  const hideAfterDelay = () => {
    clearOpenTimer();
    clearCloseTimer();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setOpen(false);
    }, HOVER_CLOSE_DELAY_MS);
  };
  const hideNow = () => {
    clearOpenTimer();
    clearCloseTimer();
    setOpen(false);
  };

  return {
    anchor,
    tooltipId,
    open,
    item,
    details,
    loadState,
    showNow,
    showAfterDelay,
    hideAfterDelay,
    hideNow,
    clearCloseTimer,
  };
}

export function UserLinkGithubPreview({
  link,
  workItem,
  cwd,
  compact,
}: {
  link: UserLink;
  workItem: GithubWorkItemLink;
  cwd?: string;
  compact: boolean;
}) {
  const { t } = useLocale();
  const {
    anchor,
    tooltipId,
    open,
    item,
    details,
    loadState,
    showNow,
    showAfterDelay,
    hideAfterDelay,
    hideNow,
    clearCloseTimer,
  } = useGithubWorkItemPreview(workItem, cwd);

  const kindLabel =
    workItem.kind === "pr"
      ? t("card.inbox.pr")
      : t("card.inbox.issue");
  const compactKind =
    workItem.kind === "pr"
      ? t("card.inbox.pr_short")
      : t("card.inbox.issue");
  const itemTitle = item?.title.trim();

  return (
    <>
      <a
        ref={anchor}
        href={link.url}
        data-user-link-preview
        data-github-work-item-chip={workItem.kind}
        data-compact={compact || undefined}
        aria-label={t("card.inbox.open_item_aria", {
            kind: kindLabel.toLowerCase(),
            number: workItem.number,
            repo: workItem.repo,
            title: itemTitle ? `: ${itemTitle}` : "",
          })}
        aria-describedby={open ? tooltipId : undefined}
        className={`group mx-px inline-flex max-w-full items-center gap-1 rounded-md border-0 bg-transparent p-0 text-content/70 no-underline shadow-none outline-none transition-[color,transform] duration-[140ms] ease-[var(--motion-ease-out)] hover:text-content focus-visible:ring-2 focus-visible:ring-accent/60 active:scale-[0.98] motion-reduce:transition-none pb-px ${
          compact
            ? "align-middle text-xs leading-4"
            : "align-[-0.25em] text-[11px] leading-4"
        }`}
        onMouseEnter={showAfterDelay}
        onMouseLeave={hideAfterDelay}
        onFocus={showNow}
        onBlur={hideNow}
        onClick={(event) => {
          hideNow();
          openExternalLink(event, link.url);
        }}
      >
        <span
          className={` inline-flex shrink-0 items-center font-medium ${
            compact
              ? "h-[18px] gap-0.5 rounded-[6px] px-1.5"
              : "h-5 gap-1 rounded-[5px] px-1.5"
          } ${
            workItem.kind === "pr"
              ? "bg-violet-400/10 text-violet-400/90"
              : "bg-emerald-400/10 text-emerald-400/90"
          }`}
        >
          {workItem.kind === "pr" ? (
            <GitPullRequest
              className={compact ? "size-3" : "size-3.5"}
              aria-hidden="true"
            />
          ) : (
            <CircleDot
              className={compact ? "size-3" : "size-3.5"}
              aria-hidden="true"
            />
          )}
          {compactKind} #{workItem.number}
        </span>
      </a>
      <Popover
        open={open}
        anchor={anchor}
        side="top"
        align="start"
        gap={6}
        width={360}
        constrainHeight={false}
        onDismiss={hideNow}
        id={tooltipId}
        role="tooltip"
        data-github-work-item-popover
        className="p-3.5 font-sans text-content"
        onMouseEnter={clearCloseTimer}
        onMouseLeave={hideAfterDelay}
      >
        <UserLinkGithubCard
          parsed={workItem}
          item={item}
          details={details}
          loadState={loadState}
        />
      </Popover>
    </>
  );
}
