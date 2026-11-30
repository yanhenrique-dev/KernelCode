import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import { useMemo } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { projectKey, projectName } from "../../../shared/lib/paths";
import {
  CheckCheck,
  CircleAlert,
  CircleX,
  ListFilter,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
} from "../../../shared/ui/icons";
import {
  inboxEmptyMessage,
} from "../model/inboxEmptyMessage";
import {
  inboxItemKey,
  isNotGitRepositoryError,
  type InboxItem,
  type InboxProviderErrors,
} from "../model/githubTasks";
import {
  INBOX_SOURCE_LABELS,
  type InboxSource,
} from "../model/inboxFilters";
import { relatedSessionsForInboxItem } from "../../sessions/data/sessionWorkItem";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import { useProjectAppearance } from "../../projects/hooks/useProjectAppearance";
import {
  resolveTabGroupColor,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";
import { InboxCard, InboxSourceTab } from "./InboxListPresentation";

export function InboxListPane({
  paneRef,
  dragging,
  onPanePointerDown,
  onPaneDoubleClick,
  setListScrollRef,
  loadMoreRef,
  connectButtonRef,
  visibleSources,
  connectableSources,
  source,
  unseenSources,
  providerErrors,
  connectMenuOpen,
  onConnectToggle,
  onSourceChange,
  noSourcesConnected,
  searchInput,
  onSearchChange,
  filterMenu,
  onFilterButtonClick,
  filtersActive,
  sourceHasUnseen,
  sourceEntries,
  onMarkRead,
  onRefresh,
  loading,
  revalidating,
  readStatusError,
  onReadStatusError,
  sourceError,
  items,
  visibleItems,
  shownItems,
  selected,
  unseenKeys,
  narrowedByUser,
  searchNarrowed,
  assignedToMe,
  projectCount,
  sessions,
  logos,
  appearance,
  hasMoreItems,
  onSelectItem,
}: {
  paneRef: (element: HTMLDivElement | null) => void;
  dragging: boolean;
  onPanePointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPaneDoubleClick: () => void;
  setListScrollRef: (element: HTMLDivElement | null) => void;
  loadMoreRef: RefObject<HTMLLIElement | null>;
  connectButtonRef: RefObject<HTMLButtonElement | null>;
  visibleSources: InboxSource[];
  connectableSources: InboxSource[];
  source: InboxSource;
  unseenSources: Set<InboxSource>;
  providerErrors: InboxProviderErrors;
  connectMenuOpen: boolean;
  onConnectToggle: () => void;
  onSourceChange: (source: InboxSource) => void;
  noSourcesConnected: boolean;
  searchInput: string;
  onSearchChange: (value: string) => void;
  filterMenu: { x: number; y: number } | null;
  onFilterButtonClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  filtersActive: boolean;
  sourceHasUnseen: boolean;
  sourceEntries: readonly { key: string; updatedAt: string | number }[];
  onMarkRead: () => boolean;
  onRefresh: () => void;
  loading: boolean;
  revalidating: boolean;
  readStatusError: string | null;
  onReadStatusError: (value: string | null) => void;
  sourceError: string | null;
  items: InboxItem[];
  visibleItems: InboxItem[];
  shownItems: InboxItem[];
  selected: InboxItem | null;
  unseenKeys: ReadonlySet<string>;
  narrowedByUser: boolean;
  searchNarrowed: boolean;
  assignedToMe: boolean;
  projectCount: number;
  sessions: readonly SessionSummary[];
  logos: Record<string, string>;
  appearance: ReturnType<typeof useProjectAppearance>;
  hasMoreItems: boolean;
  onSelectItem: (key: string) => void;
}) {
  const { t } = useLocale();
  // A match scans the whole sessions array. Build one index for the rendered
  // window instead of rescanning it for every card on every presence update.
  const relatedCountByKey = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of shownItems) {
      counts.set(
        inboxItemKey(item),
        relatedSessionsForInboxItem(item, sessions).length,
      );
    }
    return counts;
  }, [shownItems, sessions]);
  return (
    <div
      ref={paneRef}
      className="relative flex h-full min-h-0 shrink-0 flex-col border-r border-stroke"
    >
      <div className="flex h-9 shrink-0 items-center gap-px border-b border-stroke px-2">
        {visibleSources.length > 0 ? (
          <div
            role="tablist"
            aria-label={t("inbox.list.source")}
            className="flex min-w-0 basis-0 items-center gap-px"
            style={{ flexGrow: visibleSources.length }}
          >
            {visibleSources.map((option) => (
              <InboxSourceTab
                key={option}
                source={option}
                selected={source === option}
                unseen={unseenSources.has(option)}
                error={providerErrors[option]}
                onSelect={onSourceChange}
              />
            ))}
          </div>
        ) : null}
        {connectableSources.length > 0 ? (
          <button
            ref={connectButtonRef}
            type="button"
            aria-label={t("inbox.list.connect")}
            aria-haspopup="menu"
            aria-expanded={connectMenuOpen}
            title={t("inbox.list.connect")}
            onClick={onConnectToggle}
            className={`flex h-6 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] leading-none ${
              connectMenuOpen
                ? "bg-selection text-content"
                : "text-content/40 hover:bg-content/5 hover:text-content"
            }`}
          >
            <Plus className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span className="min-w-0 truncate">
              {t("inbox.list.add_connection")}
            </span>
          </button>
        ) : null}
      </div>
      {noSourcesConnected ? null : (
        <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2">
          <div className="relative flex h-7 min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute left-2 size-3 shrink-0 opacity-50" />
            <input
              value={searchInput}
              onChange={(event) => onSearchChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                if (searchInput) onSearchChange("");
                else event.currentTarget.blur();
              }}
              placeholder={t("inbox.list.filter")}
              aria-label={t("inbox.list.filter")}
              spellCheck={false}
              autoComplete="off"
              className="h-7 w-full rounded-md bg-transparent pl-7 pr-2 text-[12px] text-content outline-none placeholder:text-content/40"
            />
          </div>
          <button
            type="button"
            title={t("inbox.list.filter")}
            aria-label={t("inbox.list.filter")}
            aria-expanded={!!filterMenu}
            aria-haspopup="menu"
            onClick={onFilterButtonClick}
            className={`grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content ${
              filterMenu || filtersActive ? "bg-selection text-content" : ""
            }`}
          >
            <ListFilter className="size-3" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            title={t("inbox.list.mark_read")}
            aria-label={t("inbox.list.mark_read")}
            disabled={!sourceHasUnseen}
            onClick={() =>
              onReadStatusError(onMarkRead() ? null : t("inbox.list.read_error"))
            }
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-content/45"
          >
            <CheckCheck className="size-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            aria-label={t("inbox.list.refresh")}
            onClick={onRefresh}
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
          >
            {loading || revalidating ? (
              <LoaderCircle
                className="size-3.5 animate-spin motion-reduce:animate-none"
                strokeWidth={1.75}
              />
            ) : (
              <RefreshCw className="size-3.5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      )}
      {readStatusError ? (
        <p role="alert" className="px-3 py-2 text-xs text-red-400">
          {readStatusError}
        </p>
      ) : null}
      {sourceError && isNotGitRepositoryError(sourceError) ? (
        <p className="flex items-start gap-2 border-b border-content/10 px-3 py-2 text-[11px] leading-snug text-content/50">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
          <span className="min-w-0 flex-1">
            {t("inbox.list.not_a_repo", {
              source: INBOX_SOURCE_LABELS[source],
            })}
          </span>
        </p>
      ) : sourceError ? (
        <div
          role="alert"
          className="flex items-start gap-2 border-b border-rose-400/15 bg-rose-400/[0.06] px-3 py-2 text-[11px] leading-snug text-rose-300"
        >
          <CircleX className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} />
          <span className="min-w-0 flex-1 break-words">{sourceError}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="shrink-0 rounded px-1.5 py-0.5 font-medium text-rose-200/85 hover:bg-rose-400/10 hover:text-rose-100"
          >
            {t("inbox.list.retry")}
          </button>
        </div>
      ) : null}
      <div
        ref={setListScrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none"
      >
        {noSourcesConnected ? (
          <p className="px-3 py-3 text-[12px] text-content/50">
            {t("inbox.list.connect_notice")}
          </p>
        ) : sourceError &&
          sourceEntries.length === 0 &&
          !isNotGitRepositoryError(sourceError) ? (
          <p className="px-3 py-2 text-[12px] text-content/50">
            {t("inbox.list.error_empty", {
              source: INBOX_SOURCE_LABELS[source],
            })}
          </p>
        ) : loading && items.length === 0 ? (
          <div className="flex justify-center py-10 text-content/40">
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.75} />
          </div>
        ) : visibleItems.length === 0 ? (
          <p className="px-3 py-2 text-[12px] text-content/50">
            {inboxEmptyMessage(
              {
                source,
                narrowedByUser,
                searchNarrowed,
                assignedToMe,
                projectCount,
              },
              t,
              INBOX_SOURCE_LABELS[source],
            )}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5 p-1.5">
            {shownItems.map((item) => {
              const key = inboxItemKey(item);
              const projectId = projectKey(item.projectPath);
              return (
                <li key={key}>
                  <InboxCard
                    item={item}
                    active={selected != null && key === inboxItemKey(selected)}
                    unseen={unseenKeys.has(key)}
                    logoPath={resolveTabGroupLogo(projectId, logos)}
                    mascotName={resolveTabGroupMascot(
                      projectId,
                      appearance.groupMascots,
                    )}
                    mascotColor={resolveTabGroupColor(
                      projectId,
                      appearance.groupColors,
                      appearance.groupCustomColors,
                      projectName(item.projectPath),
                    )}
                    relatedSessionCount={relatedCountByKey.get(key) ?? 0}
                    onSelect={() => onSelectItem(key)}
                  />
                </li>
              );
            })}
            {hasMoreItems ? (
              <li ref={loadMoreRef} aria-hidden className="h-px list-none" />
            ) : null}
          </ul>
        )}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("inbox.list.resize")}
        className={`absolute inset-y-0 -right-px z-10 w-1.5 cursor-col-resize touch-none ${
          dragging ? "bg-content/15" : "hover:bg-content/10"
        }`}
        onPointerDown={onPanePointerDown}
        onDoubleClick={onPaneDoubleClick}
      />
    </div>
  );
}
