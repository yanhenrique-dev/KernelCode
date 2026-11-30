import {
  useEffect,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { LIST_PAGE_SIZE } from "../../shared/lib/listWindow";
import type { SidebarTabId } from "../../features/settings/model/appearance";

type Options = {
  sessionListKey: string;
  tab: SidebarTabId;
  hasMoreSessions: boolean;
  shownUngroupedCount: number;
  sessionsScrollRef: RefObject<HTMLDivElement | null>;
  loadMoreRef: RefObject<HTMLLIElement | null>;
  setSessionListLimit: Dispatch<SetStateAction<number>>;
  setFilterMenu: (menu: null) => void;
  setSearchQuery: (query: string) => void;
};

/**
 * The session list's viewport effects: reset the page when filters change,
 * request the next page near the sentinel, clear the search when leaving the
 * sessions tab, and close popovers on scroll.
 */
export function useSidebarListEffects({
  sessionListKey,
  tab,
  hasMoreSessions,
  shownUngroupedCount,
  sessionsScrollRef,
  loadMoreRef,
  setSessionListLimit,
  setFilterMenu,
  setSearchQuery,
}: Options) {
  useEffect(() => {
    setSessionListLimit(LIST_PAGE_SIZE);
    const scroller = sessionsScrollRef.current;
    if (scroller) scroller.scrollTop = 0;
  }, [sessionListKey, sessionsScrollRef, setSessionListLimit]);

  useEffect(() => {
    if (tab !== "sessions" || !hasMoreSessions) return;
    const sentinel = loadMoreRef.current;
    const root = sessionsScrollRef.current;
    if (!sentinel || !root) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setSessionListLimit((current) => current + LIST_PAGE_SIZE);
      },
      { root, rootMargin: "240px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    tab,
    hasMoreSessions,
    loadMoreRef,
    sessionsScrollRef,
    setSessionListLimit,
    shownUngroupedCount,
  ]);

  useEffect(() => {
    if (tab !== "sessions") {
      setFilterMenu(null);
      setSearchQuery("");
    }
  }, [setFilterMenu, setSearchQuery, tab]);
}
