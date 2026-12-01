import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { Inbox } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { OverlayNav } from "../../../shared/ui/OverlayNav";
import { WindowControls } from "../../../platform/tauri/WindowControls";
import { useDragResize } from "../../../shared/hooks/useDragResize";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { useProjectAppearance } from "../../projects/hooks/useProjectAppearance";
import type { RecentProject } from "../../projects/model/recents";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import { relatedSessionsForInboxItem } from "../../sessions/data/sessionWorkItem";
import type { LinkedWorkItem } from "../../sessions/model/session";
import { inboxAskKey } from "../model/inboxAsk";
import { markInboxItemsSeen } from "../model/inboxSeen";
import type { ConnectableInboxSource } from "../model/inboxFilters";
import { saveHiddenLinearTeamIds } from "../model/linear";
import { saveHiddenJiraProjectIds } from "../model/jira";
import type { InboxItem } from "../model/githubTasks";
import { InboxConnectMenu } from "./InboxConnectMenu";
import { InboxDetailBody } from "./InboxDetailBody";
import {
  InboxDiscussionPanel,
  type InboxSessionPortal,
} from "./InboxDiscussionPanel";
import { InboxFiltersMenu, INBOX_FILTER_MENU_WIDTH } from "./InboxFiltersMenu";
import { InboxListPane } from "./InboxListPane";
import { inboxProjectOptions } from "./InboxPresentation";
import type { CiRepairProps } from "./LinkedWorkItemPanel";
import { useInboxListData } from "./useInboxListData";
import { useInboxListSelection } from "./useInboxListSelection";
import { useInboxSources } from "./useInboxSources";
import { useInboxViewSeen } from "./useInboxViewSeen";

export { GithubPrActions } from "./InboxPrActions";
export { LinkedWorkItemPanel } from "./LinkedWorkItemPanel";
export { inboxStatusMark } from "../model/inboxStatusMark";
export { InboxDetail } from "./InboxDetail";

const MIN_WIDTH = 240;
const MAX_WIDTH = 420;

const DEFAULT_WIDTH = 280;

let rememberedWidth = DEFAULT_WIDTH;

type Props = {
  tabbed?: boolean;
  active?: boolean;
  onAsk: (item: InboxItem) => Promise<string>;
  onAskRestart: (item: InboxItem) => Promise<string>;
  onAskMount: (portal: InboxSessionPortal | null) => void;
  cwd: string;
  /** Shows only this project's items, plus ones not tied to any project. */
  scopeProject?: string;
  recents: RecentProject[];
  besideRail?: boolean;
  onClose?: () => void;
  onToggleSidebar?: () => void;
  onStart?: (item: InboxItem, body?: string) => void | Promise<void>;
  repairSessions?: CiRepairProps["repairSessions"];
  onRepairChecks?: CiRepairProps["onRepairChecks"];
  sessions?: readonly SessionSummary[];
  onOpenSession?: (sessionId: string) => void | Promise<void>;
  /** Session-card destination to reveal after the Inbox list loads. */
  target?: LinkedWorkItem | null;
  /** Opens Settings on the card where the given source is connected. */
  onOpenIntegrations: (source: ConnectableInboxSource) => void;
};

export function InboxView({
  tabbed = false,
  active = true,
  onAsk,
  onAskRestart,
  onAskMount,
  cwd,
  scopeProject,
  recents,
  besideRail = false,
  onClose,
  onToggleSidebar,
  onStart,
  repairSessions,
  onRepairChecks,
  sessions = [],
  onOpenSession,
  target = null,
  onOpenIntegrations,
}: Props) {
  const { t } = useLocale();
  const [discussionOpen, setDiscussionOpen] = useState(false);
  const listLock = useLockOverscroll<HTMLDivElement>();
  const listScrollRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLLIElement>(null);
  const setListScrollRef = useCallback(
    (element: HTMLDivElement | null) => {
      listLock(element);
      listScrollRef.current = element;
    },
    [listLock],
  );
  const onCloseRef = useRef(onClose);
  // Keep the latest callback without mutating a ref during render.
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const logos = useTabGroupLogos();
  const appearance = useProjectAppearance();

  const [refresh, setRefresh] = useState(0);
  const bumpRefresh = useCallback(() => {
    setRefresh((value) => value + 1);
  }, []);
  const [connectMenuOpen, setConnectMenuOpen] = useState(false);
  const connectButtonRef = useRef<HTMLButtonElement | null>(null);
  const [filterMenu, setFilterMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [readStatusError, setReadStatusError] = useState<string | null>(null);

  const sources = useInboxSources({ onProviderChange: bumpRefresh });
  const data = useInboxListData({
    cwd,
    recents,
    scopeProject,
    source: sources.source,
    sourceAvailable: sources.sourceAvailable,
    target,
    refresh,
    linearHiddenTeamIds: sources.linearHiddenTeamIds,
    jiraHiddenProjectIds: sources.jiraHiddenProjectIds,
    setSource: sources.setSource,
  });
  const selection = useInboxListSelection({
    visibleItems: data.visibleItems,
    targetSelectionKey: data.targetSelectionKey,
    listScrollRef,
    loadMoreRef,
    activeFilters: data.activeFilters,
    searchInput: data.searchInput,
    source: sources.source,
    linearHiddenTeamIds: sources.linearHiddenTeamIds,
    jiraHiddenProjectIds: sources.jiraHiddenProjectIds,
  });
  const seen = useInboxViewSeen({
    items: data.items,
    scopedItems: data.scopedItems,
    targetItem: data.targetItem,
    source: sources.source,
    sourceAvailable: sources.sourceAvailable,
    selected: selection.selected,
  });
  const projectOptions = useMemo(
    () => inboxProjectOptions(data.shownProjects, logos, appearance),
    [appearance, data.shownProjects, logos],
  );

  const resize = useDragResize({
    min: MIN_WIDTH,
    max: () => Math.min(MAX_WIDTH, Math.round(window.innerWidth * 0.5)),
    defaultWidth: DEFAULT_WIDTH,
    initial: rememberedWidth,
    onCommit: (width) => {
      rememberedWidth = width;
    },
  });

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape in a field cancels the edit. Menus and dialogs handle the key
      // first, in the capture phase, and prevent it from reaching this point.
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          "input, textarea, select, [contenteditable='true'], [role='dialog'], [aria-modal='true']",
        )
      ) {
        return;
      }
      event.preventDefault();
      if (filterMenu) {
        setFilterMenu(null);
        return;
      }
      if (connectMenuOpen) {
        setConnectMenuOpen(false);
        return;
      }
      onCloseRef.current?.();
    };
    // Bubble phase: Popover and the project picker listen in the capture
    // phase, so an open surface consumes Escape before the view closes.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, connectMenuOpen, filterMenu]);

  const onFilterButtonClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (filterMenu) {
      setFilterMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setFilterMenu({
      x: rect.right - INBOX_FILTER_MENU_WIDTH,
      y: rect.bottom + 2,
    });
  };

  const searchNarrowed = data.searchInput.trim().length > 0;
  const narrowedByUser = searchNarrowed || data.filtersActive;
  const sourceError = data.providerErrors[sources.source] ?? null;

  const list = (
    <InboxListPane
      paneRef={resize.setPaneRef}
      dragging={resize.dragging}
      onPanePointerDown={resize.onPointerDown}
      onPaneDoubleClick={resize.onDoubleClick}
      setListScrollRef={setListScrollRef}
      loadMoreRef={loadMoreRef}
      connectButtonRef={connectButtonRef}
      visibleSources={sources.visibleSources}
      connectableSources={sources.connectableSources}
      source={sources.source}
      unseenSources={seen.unseenSources}
      providerErrors={data.providerErrors}
      connectMenuOpen={connectMenuOpen}
      onConnectToggle={() => setConnectMenuOpen((open) => !open)}
      onSourceChange={sources.selectSource}
      noSourcesConnected={sources.noSourcesConnected}
      searchInput={data.searchInput}
      onSearchChange={data.setSearchInput}
      filterMenu={filterMenu}
      onFilterButtonClick={onFilterButtonClick}
      filtersActive={data.filtersActive}
      sourceHasUnseen={seen.sourceHasUnseen}
      sourceEntries={seen.sourceEntries}
      onMarkRead={() => markInboxItemsSeen(seen.sourceEntries)}
      onRefresh={bumpRefresh}
      loading={data.loading}
      revalidating={data.revalidating}
      readStatusError={readStatusError}
      onReadStatusError={setReadStatusError}
      sourceError={sourceError}
      items={data.items}
      visibleItems={data.visibleItems}
      shownItems={selection.shownItems}
      selected={selection.selected}
      unseenKeys={seen.unseenKeys}
      narrowedByUser={narrowedByUser}
      searchNarrowed={searchNarrowed}
      assignedToMe={data.activeFilters.assignedToMe}
      projectCount={data.projects.length}
      sessions={sessions}
      logos={logos}
      appearance={appearance}
      hasMoreItems={selection.hasMoreItems}
      onSelectItem={selection.setSelectedKey}
    />
  );

  const filtersPortal = filterMenu ? (
    <InboxFiltersMenu
      x={filterMenu.x}
      y={filterMenu.y}
      projects={projectOptions}
      linearProjects={data.linearProjects}
      linearTeams={sources.linearTeams}
      hiddenLinearTeamIds={sources.linearHiddenTeamIds}
      jiraProjects={sources.jiraProjects}
      hiddenJiraProjectIds={sources.jiraHiddenProjectIds}
      source={sources.source}
      filters={data.activeFilters}
      onChange={data.onFiltersChange}
      onLinearTeamsChange={saveHiddenLinearTeamIds}
      onJiraProjectsChange={saveHiddenJiraProjectIds}
      onClose={() => setFilterMenu(null)}
    />
  ) : null;

  const connectPortal =
    connectMenuOpen && sources.connectableSources.length > 0 ? (
      <InboxConnectMenu
        anchor={connectButtonRef}
        sources={sources.connectableSources}
        onConnect={onOpenIntegrations}
        onClose={() => setConnectMenuOpen(false)}
      />
    ) : null;

  return (
    <div
      role="region"
      aria-label={t("inbox.list.region")}
      data-app-inbox
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {!tabbed ? (
        <div
          data-app-view-header
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {besideRail ? null : (
            <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />
          )}
          <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[13px]">
            <Inbox
              className="size-3.5 shrink-0 text-content/45"
              strokeWidth={1.75}
            />
            <span className="min-w-0 truncate text-content">
              {t("inbox.list.region")}
            </span>
          </div>
          <WindowControls />
        </div>
      ) : null}

      <div className="flex min-h-0 min-w-0 flex-1">
        {list}
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <div className="min-h-0 min-w-0 flex-1">
            <InboxDetailBody
              item={selection.selected}
              cwd={cwd}
              projects={projectOptions}
              revision={refresh}
              relatedSessions={
                selection.selected
                  ? relatedSessionsForInboxItem(selection.selected, sessions)
                  : []
              }
              onDiscuss={() => setDiscussionOpen(true)}
              onStart={onStart}
              repairSessions={repairSessions}
              onRepairChecks={onRepairChecks}
              onOpenSession={onOpenSession}
              onItemChange={data.updateInboxItem}
            />
          </div>
          {discussionOpen && selection.selected ? (
            <InboxDiscussionPanel
              onOpen={onAsk}
              onRestart={onAskRestart}
              onMount={onAskMount}
              key={inboxAskKey(selection.selected)}
              item={selection.selected}
              onClose={() => setDiscussionOpen(false)}
            />
          ) : null}
        </div>
      </div>
      {filtersPortal}
      {connectPortal}
    </div>
  );
}
