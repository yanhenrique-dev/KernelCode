import { useGithubPrChecks } from "../hooks/useGithubPrChecks";
import { summarizePrChecks } from "../model/githubPrChecks";
import { openUrl } from "../../../platform/tauri/opener";

import { projectName } from "../../../shared/lib/paths";
import {
  ExternalLink,
  Inbox,
} from "../../../shared/ui/icons";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { InboxFiltersMenu, INBOX_FILTER_MENU_WIDTH } from "./InboxFiltersMenu";
import { InboxConnectMenu } from "./InboxConnectMenu";
import { InboxProviderMark } from "./InboxProviderMark";
import { OverlayNav } from "../../../shared/ui/OverlayNav";
import { WindowControls } from "../../../platform/tauri/WindowControls";
import { useDragResize } from "../../../shared/hooks/useDragResize";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { useProjectAppearance } from "../../projects/hooks/useProjectAppearance";
import {
  githubStatus,
  githubReviewDecisionLabel,
  githubWorkItem,
  gitlabAttentionLabel,
  inboxItemKey,
  inboxItemRef,
  inboxItemStatus,
  inboxListCacheKey,
  inboxListIsFresh,
  inboxProjectsForRail,
  listInboxItems,
  peekInboxList,
  subscribeInboxList,
  type InboxItem,
  type InboxProviderErrors,
  type InboxQuery,
} from "../model/githubTasks";
import {
  applyInboxFilters,
  connectableInboxSources,
  hasActiveInboxFilters,
  loadInboxConnections,
  linearProjectOptions,
  inboxFetchState,
  loadInboxFilters,
  loadInboxSource,
  pruneInboxFilters,
  saveInboxFilters,
  resolveInboxSource,
  saveInboxConnections,
  saveInboxSource,
  visibleInboxSources,
  type ConnectableInboxSource,
  type InboxFilters,
  type InboxSource,
} from "../model/inboxFilters";
import { inProjectScope } from "../../projects/model/projectScope";
import {
  sameProjectPath,
  type RecentProject,
} from "../../projects/model/recents";

import type { SessionSummary } from "../../sessions/data/sessionStore";
import {
  inboxItemMatchesLinkedWorkItem,
  linkedWorkItemInboxKey,
  relatedSessionsForInboxItem,
} from "../../sessions/data/sessionWorkItem";
import {
  markInboxItemSeen,
  markInboxItemsSeen,
  rememberInboxItems,
  unseenInboxEntryKeys,
  useInboxSeenTick,
} from "../model/inboxSeen";
import { LIST_PAGE_SIZE, listWindowSize } from "../../../shared/lib/listWindow";
import {
  LINEAR_CHANGE_EVENT,
  linearConnected,
  listLinearTeams,
  loadHiddenLinearTeamIds,
  saveHiddenLinearTeamIds,
  type LinearTeam,
} from "../model/linear";
import {
  JIRA_CHANGE_EVENT,
  jiraConnected,
  listJiraProjects,
  loadHiddenJiraProjectIds,
  saveHiddenJiraProjectIds,
  type JiraProject,
} from "../model/jira";
import {
  GITLAB_CHANGE_EVENT,
  gitlabConnected,
} from "../model/gitlab";
import {
  AZUREDEVOPS_CHANGE_EVENT,
  azureDevOpsConnected,
} from "../model/azureDevOps";
import {
  InboxDiscussionPanel,
  type InboxSessionPortal,
} from "./InboxDiscussionPanel";
import { inboxAskKey } from "../model/inboxAsk";
import { useInboxThread } from "../hooks/useInboxThread";
import { useInboxDetailData } from "../hooks/useInboxDetailData";
import {
  inboxStatusLabel,
  inboxStatusMark,
} from "../model/inboxStatusMark";
import { useLocale } from "../../../shared/lib/locale";
import type { LinkedWorkItem } from "../../sessions/model/session";
export { inboxStatusMark } from "../model/inboxStatusMark";
import {
  inboxProjectOptions,
  type InboxProjectOption,
} from "./InboxPresentation";

export { GithubPrActions } from "./InboxPrActions";
export { LinkedWorkItemPanel } from "./LinkedWorkItemPanel";
import type { CiRepairProps } from "./LinkedWorkItemPanel";
import { InboxDetailHeader } from "./InboxDetailHeader";
import { InboxDetailContent, InboxDetailTabs } from "./InboxDetailSections";
import { InboxListPane } from "./InboxListPane";
import {
  ACTION_PANEL_HEADER,
} from "./InboxActionStyles";
import { peekInboxForRail } from "../model/inboxRailCache";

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
  const [listLimit, setListLimit] = useState(LIST_PAGE_SIZE);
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

  const [searchInput, setSearchInput] = useState("");
  const [items, setItems] = useState<InboxItem[]>(
    () => peekInboxForRail(recents, cwd)?.items ?? [],
  );
  const [loading, setLoading] = useState(
    () => peekInboxForRail(recents, cwd) == null,
  );
  const [revalidating, setRevalidating] = useState(false);
  const [readStatusError, setReadStatusError] = useState<string | null>(null);
  const [providerErrors, setProviderErrors] = useState<InboxProviderErrors>(
    () => peekInboxForRail(recents, cwd)?.errors ?? {},
  );
  const [refresh, setRefresh] = useState(0);
  const targetSelectionKey = target ? linkedWorkItemInboxKey(target) : null;
  const [selectedKey, setSelectedKey] = useState<string | null>(
    targetSelectionKey,
  );
  const [targetItem, setTargetItem] = useState<InboxItem | null>(null);
  const [filters, setFilters] = useState(loadInboxFilters);
  const [connections, setConnections] = useState(loadInboxConnections);
  const [source, setSource] = useState(() =>
    resolveInboxSource(loadInboxSource(), connections),
  );
  const [connectMenuOpen, setConnectMenuOpen] = useState(false);
  const connectButtonRef = useRef<HTMLButtonElement | null>(null);
  const [filterMenu, setFilterMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [linearHiddenTeamIds, setLinearHiddenTeamIds] = useState(
    loadHiddenLinearTeamIds,
  );
  const [linearTeams, setLinearTeams] = useState<LinearTeam[]>([]);
  const [jiraHiddenProjectIds, setJiraHiddenProjectIds] = useState(
    loadHiddenJiraProjectIds,
  );
  const [jiraProjects, setJiraProjects] = useState<JiraProject[]>([]);
  const prevRefresh = useRef(refresh);

  // Fetches still cover every project, sharing the background poll's cache,
  // so switching projects is instant; a scoped Inbox only shows its own.
  const projects = useMemo(
    () => inboxProjectsForRail(recents, cwd),
    [cwd, recents],
  );
  const shownProjects = useMemo(
    () =>
      scopeProject
        ? projects.filter((project) =>
            sameProjectPath(project.path, scopeProject),
          )
        : projects,
    [projects, scopeProject],
  );
  const scopedItems = useMemo(
    () =>
      scopeProject
        ? items.filter((item) => inProjectScope(item.projectPath, scopeProject))
        : items,
    [items, scopeProject],
  );
  const projectOptions = useMemo(
    () => inboxProjectOptions(shownProjects, logos, appearance),
    [appearance, logos, shownProjects],
  );
  const linearProjects = useMemo(
    () => linearProjectOptions(scopedItems),
    [scopedItems],
  );
  const activeFilters = useMemo(
    () =>
      pruneInboxFilters(
        filters,
        shownProjects.map((project) => project.path),
      ),
    [filters, shownProjects],
  );
  const filtersActive = hasActiveInboxFilters(
    activeFilters,
    source,
    linearHiddenTeamIds,
    jiraHiddenProjectIds,
  );
  const fetchState = inboxFetchState(activeFilters);
  const fetchQuery = useMemo<InboxQuery>(
    () => ({
      assignedToMe: activeFilters.assignedToMe,
      state: fetchState,
      search: "",
      linearHiddenTeamIds,
      jiraHiddenProjectIds,
    }),
    [
      activeFilters.assignedToMe,
      fetchState,
      linearHiddenTeamIds,
      jiraHiddenProjectIds,
    ],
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
    if (!target) return;
    setSource("github");
    setSearchInput("");
  }, [target]);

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

  useEffect(() => {
    const onChange = () => {
      setLinearHiddenTeamIds(loadHiddenLinearTeamIds());
      setRefresh((value) => value + 1);
    };
    window.addEventListener(LINEAR_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(LINEAR_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    const onChange = () => {
      setJiraHiddenProjectIds(loadHiddenJiraProjectIds());
      setRefresh((value) => value + 1);
    };
    window.addEventListener(JIRA_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(JIRA_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    const onChange = () => setRefresh((value) => value + 1);
    window.addEventListener(GITLAB_CHANGE_EVENT, onChange);
    window.addEventListener(AZUREDEVOPS_CHANGE_EVENT, onChange);
    return () => {
      window.removeEventListener(GITLAB_CHANGE_EVENT, onChange);
      window.removeEventListener(AZUREDEVOPS_CHANGE_EVENT, onChange);
    };
  }, []);

  // The mount read does the real work: opening Settings unmounts this view, so
  // a token set there lands on the way back in. Reads can also overlap, and
  // only the newest may write, or a slow earlier answer restores a stale one.
  useEffect(() => {
    let cancelled = false;
    let latest = 0;
    const read = () => {
      const generation = ++latest;
      void Promise.allSettled([
        githubStatus(),
        linearConnected(),
        jiraConnected(),
        gitlabConnected(),
        azureDevOpsConnected(),
      ]).then(([github, linear, jira, gitlab, azuredevops]) => {
        if (cancelled || generation !== latest) return;
        setConnections((prev) => ({
          github:
            github.status === "fulfilled"
              ? github.value.connected
              : prev.github,
          linear:
            linear.status === "fulfilled"
              ? linear.value.connected
              : prev.linear,
          jira: jira.status === "fulfilled" ? jira.value.connected : prev.jira,
          gitlab:
            gitlab.status === "fulfilled"
              ? gitlab.value.connected
              : prev.gitlab,
          azuredevops:
            azuredevops.status === "fulfilled"
              ? azuredevops.value.connected
              : prev.azuredevops,
        }));
      });
    };
    read();
    window.addEventListener(LINEAR_CHANGE_EVENT, read);
    window.addEventListener(JIRA_CHANGE_EVENT, read);
    window.addEventListener(GITLAB_CHANGE_EVENT, read);
    window.addEventListener(AZUREDEVOPS_CHANGE_EVENT, read);
    return () => {
      cancelled = true;
      window.removeEventListener(LINEAR_CHANGE_EVENT, read);
      window.removeEventListener(JIRA_CHANGE_EVENT, read);
      window.removeEventListener(GITLAB_CHANGE_EVENT, read);
      window.removeEventListener(AZUREDEVOPS_CHANGE_EVENT, read);
    };
  }, []);

  useEffect(() => {
    saveInboxConnections(connections);
  }, [connections]);

  // The initial source is resolved against cached status, so storage can still
  // name a provider this view has already fallen back from.
  useEffect(() => {
    saveInboxSource(source);
    // Mount only: the temporary switch to GitHub for a linked target must not
    // be persisted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Disconnecting can pull the tab out from under the current selection.
  useEffect(() => {
    const next = resolveInboxSource(source, connections);
    if (next === source) return;
    setSource(next);
    saveInboxSource(next);
  }, [connections, source]);

  const visibleSources = visibleInboxSources(connections);
  const connectableSources = connectableInboxSources(connections);
  const sourceAvailable = visibleSources.includes(source);
  const noSourcesConnected = visibleSources.length === 0;

  // The roster has to come from Linear, not from the fetched issues: hiding a
  // team drops its issues, so a derived list could never offer it back.
  useEffect(() => {
    if (source !== "linear") return;
    let cancelled = false;
    void listLinearTeams()
      .then((teams) => {
        if (!cancelled) setLinearTeams(teams);
      })
      .catch(() => {
        if (!cancelled) setLinearTeams([]);
      });
    return () => {
      cancelled = true;
    };
  }, [source, linearHiddenTeamIds]);

  // Same for Jira: hidden projects are excluded from the fetch itself.
  useEffect(() => {
    if (source !== "jira") return;
    let cancelled = false;
    void listJiraProjects()
      .then((next) => {
        if (!cancelled) setJiraProjects(next);
      })
      .catch(() => {
        if (!cancelled) setJiraProjects([]);
      });
    return () => {
      cancelled = true;
    };
  }, [source, jiraHiddenProjectIds]);

  useEffect(() => {
    const force = refresh !== prevRefresh.current;
    prevRefresh.current = refresh;
    const cached = peekInboxList(projects, fetchQuery);
    if (cached) {
      setItems(cached.items);
      setProviderErrors(cached.errors);
      setLoading(false);
    }
    if (!force && cached && inboxListIsFresh(projects, fetchQuery)) {
      return;
    }

    let cancelled = false;
    if (cached) setRevalidating(true);
    else {
      setLoading(true);
      setProviderErrors({});
    }
    void listInboxItems(projects, fetchQuery, { force })
      .then((next) => {
        if (cancelled) return;
        setItems(next.items);
        setProviderErrors(next.errors);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (cached) return;
        setItems([]);
        const message = err instanceof Error ? err.message : String(err);
        setProviderErrors({
          github: message,
          linear: message,
          jira: message,
          gitlab: message,
          azuredevops: message,
        });
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        setRevalidating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchQuery, projects, refresh]);

  // The background poll writes the shared cache. Follow it so an open Inbox
  // reflects new items without a manual refresh.
  useEffect(() => {
    const key = inboxListCacheKey(projects, fetchQuery);
    return subscribeInboxList((nextKey, result) => {
      if (nextKey !== key) return;
      setItems(result.items);
      setProviderErrors(result.errors);
      setLoading(false);
      setRevalidating(false);
    });
  }, [fetchQuery, projects]);

  useEffect(() => {
    if (
      !target ||
      items.some((item) => inboxItemMatchesLinkedWorkItem(item, target))
    ) {
      return;
    }
    let cancelled = false;
    void githubWorkItem(cwd, target.repo, target.kind, target.number)
      .then((item) => {
        if (cancelled) return;
        setTargetItem({
          ...item,
          projectPath: cwd,
          provider: "github",
        });
      })
      .catch(() => {
        // The normal Inbox remains usable when an exact lookup is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, items, target, targetSelectionKey]);

  const visibleItems = useMemo(() => {
    if (!sourceAvailable) return [];
    const visible = applyInboxFilters(
      scopedItems,
      activeFilters,
      searchInput,
      Date.now(),
      source,
    );
    if (!target || source !== "github") return visible;
    const targeted =
      items.find((item) => inboxItemMatchesLinkedWorkItem(item, target)) ??
      (targetItem && inboxItemMatchesLinkedWorkItem(targetItem, target)
        ? targetItem
        : null);
    if (!targeted || visible.includes(targeted)) return visible;
    return [targeted, ...visible];
  }, [
    activeFilters,
    items,
    scopedItems,
    searchInput,
    source,
    sourceAvailable,
    target,
    targetItem,
  ]);

  const inboxSeenTick = useInboxSeenTick();
  useEffect(() => {
    rememberInboxItems(
      items.map((item) => ({
        key: inboxItemKey(item),
        updatedAt: item.updatedAt,
        projectPath: item.projectPath,
      })),
    );
  }, [items]);
  const scopedEntries = useMemo(() => {
    const entries = scopedItems.map((item) => ({
      key: inboxItemKey(item),
      updatedAt: item.updatedAt,
    }));
    // A linked-work-item target can be shown before it reaches `scopedItems`;
    // it still needs its unseen mark.
    if (
      targetItem &&
      !scopedItems.some(
        (item) => inboxItemKey(item) === inboxItemKey(targetItem),
      )
    ) {
      entries.push({
        key: inboxItemKey(targetItem),
        updatedAt: targetItem.updatedAt,
      });
    }
    return entries;
  }, [scopedItems, targetItem]);
  const unseenKeys = useMemo(() => {
    // Re-read when any seen write lands, even though the entries are unchanged.
    void inboxSeenTick;
    return unseenInboxEntryKeys(scopedEntries);
  }, [inboxSeenTick, scopedEntries]);
  const sourceEntries = useMemo(
    () =>
      sourceAvailable
        ? scopedItems
            .filter((item) => item.provider === source)
            .map((item) => ({
              key: inboxItemKey(item),
              updatedAt: item.updatedAt,
            }))
        : [],
    [scopedItems, source, sourceAvailable],
  );
  const sourceHasUnseen = useMemo(
    () => sourceEntries.some((entry) => unseenKeys.has(entry.key)),
    [sourceEntries, unseenKeys],
  );
  const unseenSources = useMemo(() => {
    const sources = new Set<InboxSource>();
    for (const item of scopedItems) {
      if (unseenKeys.has(inboxItemKey(item))) sources.add(item.provider);
    }
    return sources;
  }, [scopedItems, unseenKeys]);

  const searchNarrowed = searchInput.trim().length > 0;
  const narrowedByUser = searchNarrowed || filtersActive;
  const sourceError = providerErrors[source] ?? null;

  const selectedByKey = visibleItems.find(
    (item) => inboxItemKey(item) === selectedKey,
  );
  const waitingForTarget =
    !!targetSelectionKey && selectedKey === targetSelectionKey;
  const selected =
    selectedByKey ?? (waitingForTarget ? null : visibleItems[0]) ?? null;
  const autoSeenRef = useRef<string | null>(null);
  useEffect(() => {
    // The detail pane opens the newest row on its own. Opening it is reading
    // it: clear the unread dot without waiting for a second click.
    if (!selected) return;
    const key = inboxItemKey(selected);
    if (!unseenKeys.has(key)) return;
    const stamp = `${key}:${selected.updatedAt}`;
    if (autoSeenRef.current === stamp) return;
    autoSeenRef.current = stamp;
    markInboxItemSeen({ key, updatedAt: selected.updatedAt });
  }, [selected, unseenKeys]);

  const updateInboxItem = useCallback((next: InboxItem) => {
    const key = inboxItemKey(next);
    setItems((current) =>
      current.map((entry) => (inboxItemKey(entry) === key ? next : entry)),
    );
    setTargetItem((current) =>
      current && inboxItemKey(current) === key ? next : current,
    );
  }, []);
  const shownItemCount = listWindowSize(visibleItems.length, listLimit);
  const shownItems = visibleItems.slice(0, shownItemCount);
  const hasMoreItems = shownItemCount < visibleItems.length;

  useEffect(() => {
    setListLimit(LIST_PAGE_SIZE);
    const scroller = listScrollRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [
    activeFilters,
    jiraHiddenProjectIds,
    linearHiddenTeamIds,
    searchInput,
    source,
  ]);

  useEffect(() => {
    if (!hasMoreItems) return;
    const sentinel = loadMoreRef.current;
    const root = listScrollRef.current;
    if (!sentinel || !root) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setListLimit((current) => current + LIST_PAGE_SIZE);
      },
      { root, rootMargin: "240px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreItems, shownItemCount]);

  useEffect(() => {
    if (!selected) {
      if (!targetSelectionKey) setSelectedKey(null);
      return;
    }
    const key = inboxItemKey(selected);
    // Keep waiting while the exact cache-miss lookup loads. Otherwise the
    // current list's first row replaces the requested key.
    if (
      targetSelectionKey &&
      selectedKey === targetSelectionKey &&
      key !== targetSelectionKey
    ) {
      return;
    }
    if (key !== selectedKey) setSelectedKey(key);
  }, [selected, selectedKey, targetSelectionKey]);

  const onFiltersChange = (next: InboxFilters) => {
    const pruned = pruneInboxFilters(
      next,
      projects.map((project) => project.path),
    );
    setFilters(pruned);
    saveInboxFilters(pruned);
  };

  const onSourceChange = (next: InboxSource) => {
    setSource(next);
    saveInboxSource(next);
  };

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

  const list = (
    <InboxListPane
      paneRef={resize.setPaneRef}
      dragging={resize.dragging}
      onPanePointerDown={resize.onPointerDown}
      onPaneDoubleClick={resize.onDoubleClick}
      setListScrollRef={setListScrollRef}
      loadMoreRef={loadMoreRef}
      connectButtonRef={connectButtonRef}
      visibleSources={visibleSources}
      connectableSources={connectableSources}
      source={source}
      unseenSources={unseenSources}
      providerErrors={providerErrors}
      connectMenuOpen={connectMenuOpen}
      onConnectToggle={() => setConnectMenuOpen((open) => !open)}
      onSourceChange={onSourceChange}
      noSourcesConnected={noSourcesConnected}
      searchInput={searchInput}
      onSearchChange={setSearchInput}
      filterMenu={filterMenu}
      onFilterButtonClick={onFilterButtonClick}
      filtersActive={filtersActive}
      sourceHasUnseen={sourceHasUnseen}
      sourceEntries={sourceEntries}
      onMarkRead={() => markInboxItemsSeen(sourceEntries)}
      onRefresh={() => setRefresh((value) => value + 1)}
      loading={loading}
      revalidating={revalidating}
      readStatusError={readStatusError}
      onReadStatusError={setReadStatusError}
      sourceError={sourceError}
      items={items}
      visibleItems={visibleItems}
      shownItems={shownItems}
      selected={selected}
      unseenKeys={unseenKeys}
      narrowedByUser={narrowedByUser}
      searchNarrowed={searchNarrowed}
      assignedToMe={activeFilters.assignedToMe}
      projectCount={projects.length}
      sessions={sessions}
      logos={logos}
      appearance={appearance}
      hasMoreItems={hasMoreItems}
      onSelectItem={setSelectedKey}
    />
  );

  const filtersPortal = filterMenu ? (
    <InboxFiltersMenu
      x={filterMenu.x}
      y={filterMenu.y}
      projects={projectOptions}
      linearProjects={linearProjects}
      linearTeams={linearTeams}
      hiddenLinearTeamIds={linearHiddenTeamIds}
      jiraProjects={jiraProjects}
      hiddenJiraProjectIds={jiraHiddenProjectIds}
      source={source}
      filters={activeFilters}
      onChange={onFiltersChange}
      onLinearTeamsChange={saveHiddenLinearTeamIds}
      onJiraProjectsChange={saveHiddenJiraProjectIds}
      onClose={() => setFilterMenu(null)}
    />
  ) : null;

  const connectPortal =
    connectMenuOpen && connectableSources.length > 0 ? (
      <InboxConnectMenu
        anchor={connectButtonRef}
        sources={connectableSources}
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
              item={selected}
              cwd={cwd}
              projects={projectOptions}
              revision={refresh}
              relatedSessions={
                selected ? relatedSessionsForInboxItem(selected, sessions) : []
              }
              onDiscuss={() => setDiscussionOpen(true)}
              onStart={onStart}
              repairSessions={repairSessions}
              onRepairChecks={onRepairChecks}
              onOpenSession={onOpenSession}
              onItemChange={updateInboxItem}
            />
          </div>
          {discussionOpen && selected ? (
            <InboxDiscussionPanel
              onOpen={onAsk}
              onRestart={onAskRestart}
              onMount={onAskMount}
              key={inboxAskKey(selected)}
              item={selected}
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

function InboxDetailBody({
  item,
  cwd,
  projects,
  revision = 0,
  relatedSessions,
  onDiscuss,
  onStart,
  repairSessions,
  onRepairChecks,
  onOpenSession,
  onItemChange,
}: {
  item: InboxItem | null;
  cwd: string;
  projects: InboxProjectOption[];
  revision?: number;
  relatedSessions: readonly SessionSummary[];
  onDiscuss?: () => void;
  onStart?: (item: InboxItem, body?: string) => void | Promise<void>;
  repairSessions?: CiRepairProps["repairSessions"];
  onRepairChecks?: CiRepairProps["onRepairChecks"];
  onOpenSession?: (sessionId: string) => void | Promise<void>;
  onItemChange?: (item: InboxItem) => void;
}) {
  const { t } = useLocale();
  if (!item) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <Inbox className="mb-3 size-6 text-content/30" strokeWidth={1.75} />
        <p className="text-[13px] text-content/45">{t("inbox.detail.empty")}</p>
      </div>
    );
  }
  return (
    <InboxDetail
      key={inboxItemKey(item)}
      item={item}
      cwd={cwd}
      projects={projects}
      revision={revision}
      relatedSessions={relatedSessions}
      onDiscuss={onDiscuss}
      onStart={onStart}
      repairSessions={repairSessions}
      onRepairChecks={onRepairChecks}
      onOpenSession={onOpenSession}
      onItemChange={onItemChange}
    />
  );
}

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
    <div
      data-inbox-detail-identity
      data-inbox-detail-fixed-header={panel ? "" : undefined}
      className={`flex min-w-0 items-center gap-2 text-[12px] text-content/50 ${
        panel ? "h-9 shrink-0 border-b border-stroke px-4 pr-[34px]" : ""
      }`}
    >
      <InboxProviderMark
        provider={item.provider}
        className="size-3.5 shrink-0"
      />
      <span className="shrink-0">
        {item.kind === "pr"
          ? gitlab
            ? t("card.inbox.mr")
            : t("card.inbox.pr")
          : t("card.inbox.issue")}
      </span>
      <span className="shrink-0 tabular-nums">{inboxItemRef(item)}</span>
      <span
        className={`flex shrink-0 items-center gap-1 ${statusMark.className}`}
      >
        <statusMark.Icon className="size-3.5" strokeWidth={1.75} />
        {status}
      </span>
      {attentionLabel ? (
        <span className="shrink-0 text-accent">{attentionLabel}</span>
      ) : null}
      {source ? <span className="min-w-0 truncate">{source}</span> : null}
      {panel ? (
        <button
          type="button"
          title={item.url ? externalActionLabel : t("inbox.detail.no_link")}
          aria-label={externalActionLabel}
          disabled={!item.url}
          onClick={() => void openUrl(item.url)}
          className={`${ACTION_PANEL_HEADER} ml-auto shrink-0 disabled:opacity-40`}
        >
          <ExternalLink className="size-3.5" strokeWidth={1.75} />
          <span className="@max-[420px]/linked:hidden">
            {externalActionLabel}
          </span>
        </button>
      ) : null}
    </div>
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

