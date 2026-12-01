import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  applyInboxFilters,
  hasActiveInboxFilters,
  inboxFetchState,
  linearProjectOptions,
  loadInboxFilters,
  pruneInboxFilters,
  saveInboxFilters,
  type InboxFilters,
  type InboxSource,
} from "../model/inboxFilters";
import {
  githubWorkItem,
  inboxItemKey,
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
import { peekInboxForRail } from "../model/inboxRailCache";
import { inProjectScope } from "../../projects/model/projectScope";
import {
  sameProjectPath,
  type RecentProject,
} from "../../projects/model/recents";
import {
  inboxItemMatchesLinkedWorkItem,
  linkedWorkItemInboxKey,
} from "../../sessions/data/sessionWorkItem";
import type { LinkedWorkItem } from "../../sessions/model/session";

/**
 * Owns the Inbox list pipeline: project scoping, filters, fetch/subscription,
 * the linked-target lookup and the filtered list the view renders.
 */
export function useInboxListData({
  cwd,
  recents,
  scopeProject,
  source,
  sourceAvailable,
  target,
  refresh,
  linearHiddenTeamIds,
  jiraHiddenProjectIds,
  setSource,
}: {
  cwd: string;
  recents: RecentProject[];
  scopeProject?: string;
  source: InboxSource;
  sourceAvailable: boolean;
  target: LinkedWorkItem | null;
  refresh: number;
  linearHiddenTeamIds: string[];
  jiraHiddenProjectIds: string[];
  setSource: (source: InboxSource) => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [items, setItems] = useState<InboxItem[]>(
    () => peekInboxForRail(recents, cwd)?.items ?? [],
  );
  const [loading, setLoading] = useState(
    () => peekInboxForRail(recents, cwd) == null,
  );
  const [revalidating, setRevalidating] = useState(false);
  const [providerErrors, setProviderErrors] = useState<InboxProviderErrors>(
    () => peekInboxForRail(recents, cwd)?.errors ?? {},
  );
  const [filters, setFilters] = useState(loadInboxFilters);
  const targetSelectionKey = target ? linkedWorkItemInboxKey(target) : null;
  const [targetItem, setTargetItem] = useState<InboxItem | null>(null);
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

  useEffect(() => {
    if (!target) return;
    setSource("github");
    setSearchInput("");
  }, [setSource, target]);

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

  const updateInboxItem = useCallback((next: InboxItem) => {
    const key = inboxItemKey(next);
    setItems((current) =>
      current.map((entry) => (inboxItemKey(entry) === key ? next : entry)),
    );
    setTargetItem((current) =>
      current && inboxItemKey(current) === key ? next : current,
    );
  }, []);

  const onFiltersChange = (next: InboxFilters) => {
    const pruned = pruneInboxFilters(
      next,
      projects.map((project) => project.path),
    );
    setFilters(pruned);
    saveInboxFilters(pruned);
  };

  return {
    searchInput,
    setSearchInput,
    items,
    loading,
    revalidating,
    providerErrors,
    projects,
    shownProjects,
    scopedItems,
    linearProjects,
    activeFilters,
    filtersActive,
    targetSelectionKey,
    targetItem,
    visibleItems,
    updateInboxItem,
    onFiltersChange,
  };
}
