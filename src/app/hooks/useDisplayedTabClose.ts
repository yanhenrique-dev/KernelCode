import { startTransition, useCallback, type Dispatch, type RefObject, type SetStateAction } from "react";

import {
  appViewForTab,
  appViewTabId,
  isViewTab,
  monoForTab,
  monoTabId,
  nextDisplayedTabAfterClose,
  type AppView,
} from "../../features/workspace/model/appViewTabs";
import type { Tab as TitleTab } from "../../features/workspace/model/titleTab";

export type DisplayedTabNavigation = {
  tabs: readonly TitleTab[];
  activeId: string;
  select?: (id: string) => void;
};

type Options = {
  displayedTabNavigation: RefObject<DisplayedTabNavigation>;
  activeTabIdRef: RefObject<string>;
  insetLayout: boolean;
  monoCovers: boolean;
  monoViewTabId: string | undefined;
  activeAppView: AppView | undefined;
  removeAppView: (view: AppView) => void;
  closeMonoView: () => void;
  setOpenMonoTabs: Dispatch<SetStateAction<string[]>>;
  setTitleTabOrder: Dispatch<SetStateAction<string[]>>;
  onCloseTitleTab: (id: string) => void;
  onCloseTabs: (ids: string[], fallbackId: string) => void;
  onCloseEveryTab: (ids: readonly string[]) => void;
  onCloseFocused: () => void;
};

/** Closing, reordering and cycling the tabs the title bar currently shows. */
export function useDisplayedTabClose({
  displayedTabNavigation,
  activeTabIdRef,
  insetLayout,
  monoCovers,
  monoViewTabId,
  activeAppView,
  removeAppView,
  closeMonoView,
  setOpenMonoTabs,
  setTitleTabOrder,
  onCloseTitleTab,
  onCloseTabs,
  onCloseEveryTab,
  onCloseFocused,
}: Options) {
  const onCloseAppView = useCallback(
    (view: AppView, selectNeighbor = true) => {
      const navigation = displayedTabNavigation.current;
      const nextId = selectNeighbor
        ? nextDisplayedTabAfterClose(
            navigation.tabs,
            navigation.activeId,
            appViewTabId(view),
          )
        : undefined;
      startTransition(() => {
        removeAppView(view);
        setTitleTabOrder((current) =>
          current.filter((id) => id !== appViewTabId(view)),
        );
        if (nextId) navigation.select?.(nextId);
      });
    },
    [displayedTabNavigation, removeAppView, setTitleTabOrder],
  );

  /** Closing a Mono's tab puts its view away when it is the one shown. */
  const onCloseMonoTab = useCallback(
    (monoId: string, selectNeighbor = true) => {
      const navigation = displayedTabNavigation.current;
      const id = monoTabId(monoId);
      const showing = navigation.activeId === id;
      const nextId =
        selectNeighbor && showing
          ? nextDisplayedTabAfterClose(navigation.tabs, navigation.activeId, id)
          : undefined;
      startTransition(() => {
        setOpenMonoTabs((current) =>
          current.filter((entry) => entry !== monoId),
        );
        setTitleTabOrder((current) => current.filter((entry) => entry !== id));
        if (nextId) navigation.select?.(nextId);
        else if (showing) closeMonoView();
      });
    },
    [
      closeMonoView,
      displayedTabNavigation,
      setOpenMonoTabs,
      setTitleTabOrder,
    ],
  );

  const closeViewTab = useCallback(
    (id: string, selectNeighbor?: boolean) => {
      const view = appViewForTab(id);
      if (view) onCloseAppView(view, selectNeighbor);
      const monoId = monoForTab(id);
      if (monoId) onCloseMonoTab(monoId, selectNeighbor);
    },
    [onCloseAppView, onCloseMonoTab],
  );

  const onCloseDisplayedTab = useCallback(
    (id: string) => {
      if (isViewTab(id)) closeViewTab(id);
      else onCloseTitleTab(id);
    },
    [closeViewTab, onCloseTitleTab],
  );

  const onCloseDisplayedTabs = useCallback(
    (ids: string[], fallbackId: string) => {
      const navigation = displayedTabNavigation.current;
      const closing = new Set(ids);
      const workspaceIds = ids.filter((id) => !isViewTab(id));
      startTransition(() => {
        for (const id of ids) {
          if (isViewTab(id)) closeViewTab(id, false);
        }
        if (workspaceIds.length > 0) {
          // Kept from a view tab, the workspace beneath falls back to one of
          // this project's shown tabs that stays open; with none left, Close
          // All keeps a blank one rather than reaching into another project.
          const workspaceFallback = isViewTab(fallbackId)
            ? [
                activeTabIdRef.current,
                ...navigation.tabs.map((tab) => tab.id),
              ].find(
                (id) =>
                  !closing.has(id) &&
                  !isViewTab(id) &&
                  navigation.tabs.some((tab) => tab.id === id),
              )
            : fallbackId;
          if (workspaceFallback) onCloseTabs(workspaceIds, workspaceFallback);
          else onCloseEveryTab(workspaceIds);
        }
        if (closing.has(navigation.activeId)) navigation.select?.(fallbackId);
      });
    },
    [
      activeTabIdRef,
      closeViewTab,
      displayedTabNavigation,
      onCloseEveryTab,
      onCloseTabs,
    ],
  );

  const onCloseAllDisplayedTabs = useCallback(
    (ids: readonly string[]) => {
      startTransition(() => {
        for (const id of ids) {
          if (isViewTab(id)) closeViewTab(id, false);
        }
        onCloseEveryTab(ids.filter((id) => !isViewTab(id)));
      });
    },
    [closeViewTab, onCloseEveryTab],
  );

  const onCloseVisibleTab = useCallback(() => {
    if (insetLayout && monoCovers && monoViewTabId) closeViewTab(monoViewTabId);
    else if (insetLayout && activeAppView) onCloseAppView(activeAppView);
    else onCloseFocused();
  }, [
    activeAppView,
    closeViewTab,
    insetLayout,
    monoCovers,
    monoViewTabId,
    onCloseAppView,
    onCloseFocused,
  ]);

  return {
    onCloseAppView,
    onCloseMonoTab,
    closeViewTab,
    onCloseDisplayedTab,
    onCloseDisplayedTabs,
    onCloseAllDisplayedTabs,
    onCloseVisibleTab,
  };
}
