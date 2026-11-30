import { useCallback, type RefObject } from "react";

import {
  appViewTabId,
  type AppView,
} from "../../features/workspace/model/appViewTabs";
import type { Tab as TitleTab } from "../../features/workspace/model/titleTab";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

type Options = {
  insetLayout: boolean;
  monoCovers: boolean;
  monoViewTabId: string | undefined;
  activeAppView: AppView | undefined;
  activeTabId: string;
  titleTabs: readonly TitleTab[];
  displayedTabNavigation: RefObject<DisplayedTabNavigation>;
  onSelectTitleTab: (id: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onActivate: (slot: number) => void;
  onCloseOtherTabs: () => void;
  onCloseAllTabs: () => void;
  onCloseDisplayedTabs: (ids: string[], fallbackId: string) => void;
  onCloseAllDisplayedTabs: (ids: readonly string[]) => void;
};

/**
 * The keyboard shortcuts that cycle, activate and close the title tabs the
 * inset layout shows. Outside it they defer to the workspace tab handlers.
 */
export function useDisplayedTabShortcuts({
  insetLayout,
  monoCovers,
  monoViewTabId,
  activeAppView,
  activeTabId,
  titleTabs,
  displayedTabNavigation,
  onSelectTitleTab,
  onNext,
  onPrev,
  onActivate,
  onCloseOtherTabs,
  onCloseAllTabs,
  onCloseDisplayedTabs,
  onCloseAllDisplayedTabs,
}: Options) {
  const onCycleVisibleTab = useCallback(
    (delta: number) => {
      if (!insetLayout) {
        (delta > 0 ? onNext : onPrev)();
        return;
      }
      const current =
        monoCovers && monoViewTabId
          ? monoViewTabId
          : activeAppView
            ? appViewTabId(activeAppView)
            : activeTabId;
      const index = titleTabs.findIndex((tab) => tab.id === current);
      const next =
        titleTabs[(index + delta + titleTabs.length) % titleTabs.length];
      if (next) onSelectTitleTab(next.id);
    },
    [
      insetLayout,
      monoCovers,
      monoViewTabId,
      activeAppView,
      activeTabId,
      titleTabs,
      onSelectTitleTab,
      onNext,
      onPrev,
    ],
  );

  const onActivateVisibleTab = useCallback(
    (slot: number) => {
      if (!insetLayout) {
        onActivate(slot);
        return;
      }
      const tab = slot < 0 ? titleTabs[titleTabs.length - 1] : titleTabs[slot];
      if (tab) onSelectTitleTab(tab.id);
    },
    [insetLayout, titleTabs, onSelectTitleTab, onActivate],
  );

  // The inset layout's shortcuts close every kind of title tab, like its
  // tab menu.
  const onCloseOtherVisibleTabs = useCallback(() => {
    if (!insetLayout) {
      onCloseOtherTabs();
      return;
    }
    const { tabs: shown, activeId } = displayedTabNavigation.current;
    if (!shown.some((tab) => tab.id === activeId)) return;
    onCloseDisplayedTabs(
      shown.filter((tab) => tab.id !== activeId).map((tab) => tab.id),
      activeId,
    );
  }, [
    insetLayout,
    onCloseOtherTabs,
    onCloseDisplayedTabs,
    displayedTabNavigation,
  ]);

  const onCloseAllVisibleTabs = useCallback(() => {
    if (!insetLayout) {
      onCloseAllTabs();
      return;
    }
    onCloseAllDisplayedTabs(
      displayedTabNavigation.current.tabs.map((tab) => tab.id),
    );
  }, [
    insetLayout,
    onCloseAllTabs,
    onCloseAllDisplayedTabs,
    displayedTabNavigation,
  ]);

  return {
    onCycleVisibleTab,
    onActivateVisibleTab,
    onCloseOtherVisibleTabs,
    onCloseAllVisibleTabs,
  };
}
