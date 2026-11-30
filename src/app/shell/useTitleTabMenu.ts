import { useCallback, useMemo, useState } from "react";
import type { Tab } from "../../features/workspace/model/titleTab";
import type { Translate } from "../../shared/lib/locale";
import {
  buildTitleTabMenuItems,
  dispatchTitleTabMenuAction,
  titleTabMenuCloseIds,
} from "./titleBarMenu";
import { tabCopy } from "./titleTabPolicy";

type MenuPosition = { tabId: string; x: number; y: number };

type Options = {
  tabs: readonly Tab[];
  t: Translate;
  onClose: (id: string) => void;
  onCloseMany: (ids: string[], fallbackId: string) => void;
  onCloseAll?: (ids: string[]) => void;
  onArchiveTab?: (id: string) => void;
  onDeleteTab?: (id: string) => void;
};

/** Owns the title tab context menu: where it opened and what it can do. */
export function useTitleTabMenu({
  tabs,
  t,
  onClose,
  onCloseMany,
  onCloseAll,
  onArchiveTab,
  onDeleteTab,
}: Options) {
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const contextTab = position
    ? tabs.find((tab) => tab.id === position.tabId)
    : undefined;
  const closeIds = useMemo(
    () => (contextTab ? titleTabMenuCloseIds(tabs, contextTab.id) : null),
    [contextTab, tabs],
  );
  const items = useMemo(
    () =>
      contextTab && closeIds
        ? buildTitleTabMenuItems({
            tab: contextTab,
            tabs,
            t,
            closeIds,
            canCloseAll: Boolean(onCloseAll),
            canArchive: Boolean(onArchiveTab),
            canDelete: Boolean(onDeleteTab),
          })
        : [],
    [closeIds, contextTab, onArchiveTab, onCloseAll, onDeleteTab, t, tabs],
  );
  const tabIds = useMemo(() => tabs.map((tab) => tab.id), [tabs]);

  const openMenu = useCallback((tabId: string, x: number, y: number) => {
    setPosition({ tabId, x, y });
  }, []);

  const closeMenu = useCallback(() => setPosition(null), []);

  const onPick = useCallback(
    (id: string) => {
      if (!contextTab || !closeIds) return;
      closeMenu();
      dispatchTitleTabMenuAction(id, {
        tab: contextTab,
        tabIds,
        closeIds,
        onClose,
        onCloseMany,
        onCloseAll,
        onArchiveTab,
        onDeleteTab,
      });
    },
    [
      closeIds,
      closeMenu,
      contextTab,
      onArchiveTab,
      onClose,
      onCloseAll,
      onCloseMany,
      onDeleteTab,
      tabIds,
    ],
  );

  const ariaLabel = contextTab
    ? `${t("shell.title.tab_actions")} ${tabCopy(contextTab, t).headline}`
    : undefined;

  return {
    position,
    contextTab,
    items,
    ariaLabel,
    openMenu,
    closeMenu,
    onPick,
  };
}
