import {
  AppWindow,
  SquarePlus,
  Trash2,
  Ungroup,
  X,
} from "../../../shared/ui/icons";
import {
  Fragment,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { MOD } from "../../../shared/lib/shortcutKeys";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";
import type {
  TabGroupMenuAction,
  TabGroupMenuExtraItem,
  TabGroupMenuRowItem,
} from "./TabGroupMenuTypes";
import {
  TabGroupMenuRow,
  TabGroupMenuSeparator,
} from "./TabGroupMenuRows";
import type { TabGroupMenuSubmenuState } from "./useTabGroupSubmenu";

type ActionItem = Omit<TabGroupMenuRowItem, "label" | "id"> & {
  id: TabGroupMenuAction;
  labelKey: LocaleKey;
};

const ITEMS: ActionItem[] = [
  {
    id: "new-tab",
    labelKey: "menu.group.new_tab",
    shortcut: `${MOD}T`,
    icon: SquarePlus,
  },
  {
    id: "new-window",
    labelKey: "menu.group.new_window",
    icon: AppWindow,
  },
  {
    id: "close-group",
    labelKey: "menu.group.close",
    shortcut: `${MOD}W`,
    icon: X,
  },
  {
    id: "ungroup",
    labelKey: "menu.group.ungroup",
    icon: Ungroup,
  },
  {
    id: "delete-group",
    labelKey: "menu.group.delete",
    danger: true,
    icon: Trash2,
  },
];

/** Default tab-group actions followed by the caller's project rows. */
export function TabGroupMenuActions({
  showActions,
  extraItems,
  onPick,
  pickExtra,
  activeRow,
  setActiveRow,
  submenu,
  setSubmenu,
}: {
  showActions: boolean;
  extraItems?: TabGroupMenuExtraItem[];
  onPick: (action: TabGroupMenuAction) => void;
  pickExtra: (id: string) => void;
  activeRow: string | null;
  setActiveRow: Dispatch<SetStateAction<string | null>>;
  submenu: TabGroupMenuSubmenuState;
  setSubmenu: Dispatch<SetStateAction<TabGroupMenuSubmenuState>>;
}) {
  const { t } = useLocale();
  const [menuList, setMenuList] = useState<HTMLDivElement | null>(null);
  const hasExtras = extraItems != null && extraItems.length > 0;

  if (!showActions && !hasExtras) return null;

  return (
    <div ref={setMenuList} className="relative isolate">
      <SlidingMenuHighlight activeKey={activeRow} container={menuList} />
      {showActions ? (
        <>
          <TabGroupMenuSeparator />

          {ITEMS.slice(0, 2).map((item) => (
            <TabGroupMenuRow
              key={item.id}
              item={{ ...item, label: t(item.labelKey) }}
              rowKey={item.id}
              onActive={() => setActiveRow(item.id)}
              onHover={() => setSubmenu(null)}
              onPick={() => onPick(item.id)}
            />
          ))}

          <TabGroupMenuSeparator />

          {ITEMS.slice(2, 4).map((item) => (
            <TabGroupMenuRow
              key={item.id}
              item={{ ...item, label: t(item.labelKey) }}
              rowKey={item.id}
              onActive={() => setActiveRow(item.id)}
              onHover={() => setSubmenu(null)}
              onPick={() => onPick(item.id)}
            />
          ))}

          <TabGroupMenuSeparator />

          {ITEMS.slice(4).map((item) => (
            <TabGroupMenuRow
              key={item.id}
              item={{ ...item, label: t(item.labelKey) }}
              rowKey={item.id}
              onActive={() => setActiveRow(item.id)}
              onHover={() => setSubmenu(null)}
              onPick={() => onPick(item.id)}
            />
          ))}
        </>
      ) : null}

      {hasExtras ? (
        <>
          <TabGroupMenuSeparator />
          {extraItems.map((item) => (
            <Fragment key={item.id}>
              {item.sepBefore ? <TabGroupMenuSeparator /> : null}
              <TabGroupMenuRow
                item={item}
                rowKey={item.id}
                expanded={submenu?.item.id === item.id}
                onActive={() => setActiveRow(item.id)}
                onHover={(anchor) =>
                  setSubmenu(
                    item.submenu && !item.disabled ? { item, anchor } : null,
                  )
                }
                onPick={(anchor) => {
                  if (item.submenu) setSubmenu({ item, anchor });
                  else pickExtra(item.id);
                }}
              />
            </Fragment>
          ))}
        </>
      ) : null}
    </div>
  );
}
