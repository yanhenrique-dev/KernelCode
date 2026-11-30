import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import type { Tab } from "../../features/workspace/model/titleTab";
import { MOD, SHIFT } from "../../platform/tauri/platform";
import type { Translate } from "../../shared/lib/locale";
import {
  titleTabClosable,
  titleTabContextCloseIds,
  titleTabsCanCloseAll,
} from "./titleTabPolicy";

export type TitleTabCloseIds = {
  others: string[];
  right: string[];
  left: string[];
};

export function titleTabMenuCloseIds(
  tabs: readonly Tab[],
  tabId: string,
): TitleTabCloseIds {
  return {
    others: titleTabContextCloseIds(tabs, tabId, "others"),
    right: titleTabContextCloseIds(tabs, tabId, "right"),
    left: titleTabContextCloseIds(tabs, tabId, "left"),
  };
}

type MenuOptions = {
  tab: Tab;
  tabs: readonly Tab[];
  t: Translate;
  closeIds: TitleTabCloseIds;
  canCloseAll: boolean;
  canArchive: boolean;
  canDelete: boolean;
};

/** The context menu for one title tab, in visual order. */
export function buildTitleTabMenuItems({
  tab,
  tabs,
  t,
  closeIds,
  canCloseAll,
  canArchive,
  canDelete,
}: MenuOptions): ExplorerMenuItem[] {
  const items: ExplorerMenuItem[] = [
    {
      kind: "item",
      id: "close",
      label: t("shell.title.close_tab"),
      shortcut: `${MOD}W`,
      disabled: !titleTabClosable(tab, tabs.length),
    },
    { kind: "sep" },
    {
      kind: "item",
      id: "others",
      label: t("shell.title.close_other_tabs"),
      disabled: closeIds.others.length === 0,
    },
    {
      kind: "item",
      id: "right",
      label: t("shell.title.close_right_tabs"),
      disabled: closeIds.right.length === 0,
    },
    {
      kind: "item",
      id: "left",
      label: t("shell.title.close_left_tabs"),
      disabled: closeIds.left.length === 0,
    },
  ];

  if (canCloseAll) {
    items.push({
      kind: "item",
      id: "all",
      label: t("shell.menu.close_all_tabs"),
      shortcut: `${MOD}${SHIFT}W`,
      disabled: !titleTabsCanCloseAll(tabs),
    });
  }

  if (tab.sessionCount > 0 && (canArchive || canDelete)) {
    items.push({ kind: "sep" });
    if (canArchive) {
      items.push({
        kind: "item",
        id: "archive",
        label: t("shell.tab.archive"),
        description:
          tab.sessionCount > 1
            ? t("shell.tab.archive_all", { count: tab.sessionCount })
            : undefined,
      });
    }
    if (canDelete) {
      items.push({
        kind: "item",
        id: "delete",
        label: t("shell.tab.delete"),
        description:
          tab.sessionCount > 1
            ? t("shell.tab.delete_all", { count: tab.sessionCount })
            : undefined,
        danger: true,
      });
    }
  }

  return items;
}

export type TitleTabMenuActions = {
  tab: Tab;
  tabIds: string[];
  closeIds: TitleTabCloseIds;
  onClose: (id: string) => void;
  onCloseMany: (ids: string[], fallbackId: string) => void;
  onCloseAll?: (ids: string[]) => void;
  onArchiveTab?: (id: string) => void;
  onDeleteTab?: (id: string) => void;
};

/** Runs the chosen tab action against the tab that opened the menu. */
export function dispatchTitleTabMenuAction(
  id: string,
  {
    tab,
    tabIds,
    closeIds,
    onClose,
    onCloseMany,
    onCloseAll,
    onArchiveTab,
    onDeleteTab,
  }: TitleTabMenuActions,
): void {
  if (id === "close") {
    onClose(tab.id);
    return;
  }
  if (id === "archive") {
    onArchiveTab?.(tab.id);
    return;
  }
  if (id === "delete") {
    onDeleteTab?.(tab.id);
    return;
  }
  if (id === "all") {
    onCloseAll?.(tabIds);
    return;
  }
  if (id === "others" || id === "right" || id === "left") {
    onCloseMany(closeIds[id], tab.id);
  }
}
