import { useEffect, useRef, useState } from "react";
import type { TabGroupMenuExtraItem } from "./TabGroupMenuTypes";

export type TabGroupMenuSubmenuState = {
  item: TabGroupMenuExtraItem;
  anchor: HTMLButtonElement;
} | null;

/** Keeps the open submenu and the pointer-intent timer in one place. */
export function useTabGroupSubmenu({
  onExtraPick,
  onClose,
}: {
  onExtraPick?: (id: string) => void | boolean;
  onClose: () => void;
}) {
  const [submenu, setSubmenu] = useState<TabGroupMenuSubmenuState>(null);
  const submenuCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelSubmenuClose = () => {
    if (submenuCloseTimer.current != null) {
      clearTimeout(submenuCloseTimer.current);
    }
    submenuCloseTimer.current = null;
  };

  const closeSubmenu = () => {
    cancelSubmenuClose();
    submenu?.anchor.focus();
    setSubmenu(null);
  };

  const scheduleSubmenuClose = () => {
    cancelSubmenuClose();
    if (submenu) submenuCloseTimer.current = setTimeout(closeSubmenu, 180);
  };

  useEffect(() => cancelSubmenuClose, [submenu]);

  const pickExtra = (id: string) => {
    if (onExtraPick?.(id) !== false) onClose();
  };

  return {
    submenu,
    setSubmenu,
    cancelSubmenuClose,
    closeSubmenu,
    scheduleSubmenuClose,
    pickExtra,
  };
}
