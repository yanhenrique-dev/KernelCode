import { useCallback, type MutableRefObject } from "react";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import {
  pruneTabVisitHistory,
  tabVisitBack,
  tabVisitForward,
  type TabVisitHistory,
} from "../../features/workspace/model/tabVisitHistory";

export type TabNavigationDeps = {
  view: {
    /** While a Mono fills the window, tab shortcuts only re-focus the app. */
    monoViewIdRef: MutableRefObject<string | null>;
  };
  tabs: {
    tabsRef: MutableRefObject<WorkspaceTab[]>;
    activeTabId: string;
    activeTabIdRef: MutableRefObject<string>;
    /** The tabs the title strip shows for the current project. */
    deckProjectTabs: WorkspaceTab[];
  };
  history: {
    tabVisitRef: MutableRefObject<TabVisitHistory>;
    tabVisitFromHistoryRef: MutableRefObject<boolean>;
    commitTabVisit: (history: TabVisitHistory) => void;
  };
  activateTab: (id: string) => void;
};

/**
 * Keyboard and title-strip navigation between tabs.
 *
 * Next/previous cycle through the project deck. Slots address the deck
 * directly, and back/forward walk the visit history after pruning tabs that
 * closed. Every command ends in `activateTab`, so the Mono-covering and
 * history bookkeeping stay in the workspace.
 */
export function useTabNavigation(deps: TabNavigationDeps) {
  const { monoViewIdRef } = deps.view;
  const { tabsRef, activeTabId, activeTabIdRef, deckProjectTabs } = deps.tabs;
  const { tabVisitRef, tabVisitFromHistoryRef, commitTabVisit } = deps.history;
  const { activateTab } = deps;

  const onNext = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabId);
      return;
    }
    const index = deckProjectTabs.findIndex((t) => t.id === activeTabId);
    if (index >= 0)
      activateTab(deckProjectTabs[(index + 1) % deckProjectTabs.length].id);
  }, [activateTab, activeTabId, deckProjectTabs, monoViewIdRef]);

  const onPrev = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabId);
      return;
    }
    const index = deckProjectTabs.findIndex((t) => t.id === activeTabId);
    if (index >= 0) {
      activateTab(
        deckProjectTabs[
          (index - 1 + deckProjectTabs.length) % deckProjectTabs.length
        ].id,
      );
    }
  }, [activateTab, activeTabId, deckProjectTabs, monoViewIdRef]);

  const onVisitBack = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabIdRef.current);
      return;
    }
    const openIds = new Set(tabsRef.current.map((tab) => tab.id));
    const pruned = pruneTabVisitHistory(
      tabVisitRef.current,
      openIds,
      activeTabIdRef.current,
    );
    const next = tabVisitBack(pruned);
    if (!next || !openIds.has(next.current)) return;
    tabVisitFromHistoryRef.current = true;
    commitTabVisit(next);
    activateTab(next.current);
  }, [
    activateTab,
    commitTabVisit,
    activeTabIdRef,
    monoViewIdRef,
    tabVisitFromHistoryRef,
    tabVisitRef,
    tabsRef,
  ]);

  const onVisitForward = useCallback(() => {
    if (monoViewIdRef.current) {
      activateTab(activeTabIdRef.current);
      return;
    }
    const openIds = new Set(tabsRef.current.map((tab) => tab.id));
    const pruned = pruneTabVisitHistory(
      tabVisitRef.current,
      openIds,
      activeTabIdRef.current,
    );
    const next = tabVisitForward(pruned);
    if (!next || !openIds.has(next.current)) return;
    tabVisitFromHistoryRef.current = true;
    commitTabVisit(next);
    activateTab(next.current);
  }, [
    activateTab,
    commitTabVisit,
    activeTabIdRef,
    monoViewIdRef,
    tabVisitFromHistoryRef,
    tabVisitRef,
    tabsRef,
  ]);

  const onActivate = useCallback(
    (slot: number) => {
      const tab =
        slot < 0
          ? deckProjectTabs[deckProjectTabs.length - 1]
          : deckProjectTabs[slot];
      if (tab) activateTab(tab.id);
    },
    [activateTab, deckProjectTabs],
  );

  return { onNext, onPrev, onVisitBack, onVisitForward, onActivate };
}
