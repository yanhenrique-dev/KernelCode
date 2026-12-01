import { useEffect, useState, type RefObject } from "react";
import { LIST_PAGE_SIZE, listWindowSize } from "../../../shared/lib/listWindow";
import { inboxItemKey, type InboxItem } from "../model/githubTasks";
import type { InboxFilters, InboxSource } from "../model/inboxFilters";

/**
 * Owns the selected row, the paged list window and the scroll sentinel that
 * grows it while the list pane is at the bottom.
 */
export function useInboxListSelection({
  visibleItems,
  targetSelectionKey,
  listScrollRef,
  loadMoreRef,
  activeFilters,
  searchInput,
  source,
  linearHiddenTeamIds,
  jiraHiddenProjectIds,
}: {
  visibleItems: InboxItem[];
  targetSelectionKey: string | null;
  listScrollRef: RefObject<HTMLDivElement | null>;
  loadMoreRef: RefObject<HTMLLIElement | null>;
  activeFilters: InboxFilters;
  searchInput: string;
  source: InboxSource;
  linearHiddenTeamIds: string[];
  jiraHiddenProjectIds: string[];
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(
    targetSelectionKey,
  );
  const [listLimit, setListLimit] = useState(LIST_PAGE_SIZE);
  const selectedByKey = visibleItems.find(
    (item) => inboxItemKey(item) === selectedKey,
  );
  const waitingForTarget =
    !!targetSelectionKey && selectedKey === targetSelectionKey;
  const selected =
    selectedByKey ?? (waitingForTarget ? null : visibleItems[0]) ?? null;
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
    listScrollRef,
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
  }, [hasMoreItems, loadMoreRef, listScrollRef, shownItemCount]);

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

  return {
    selectedKey,
    setSelectedKey,
    selected,
    shownItems,
    hasMoreItems,
  };
}
