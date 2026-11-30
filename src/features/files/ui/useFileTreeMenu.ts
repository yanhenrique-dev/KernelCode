import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from "react";
import {
  runExplorerAction,
  type ExplorerActionHandlers,
  type MenuState,
  type MenuTarget,
} from "./fileTreeMenu";

type Options = {
  cwd: string;
  rootRef: RefObject<HTMLDivElement | null>;
  rowFor: (path: string) => HTMLElement | undefined;
  onSelect: (path: string) => void;
  clearPending: () => void;
  actions: ExplorerActionHandlers;
};

/** Context-menu state, anchor/focus restoration and action dispatch. */
export function useFileTreeMenu({
  cwd,
  rootRef,
  rowFor,
  onSelect,
  clearPending,
  actions,
}: Options) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuReturnFocus = useRef<HTMLElement | null>(null);

  const openMenu = (target: MenuTarget, x: number, y: number) => {
    clearPending();
    onSelect(target.path);
    menuReturnFocus.current =
      rowFor(target.path) ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    setMenu({ x, y, target });
  };

  const closeMenu = () => {
    setMenu(null);
    const target = menuReturnFocus.current;
    menuReturnFocus.current = null;
    if (target?.isConnected) {
      requestAnimationFrame(() => target.focus({ preventScroll: true }));
    }
  };

  const onItemContextMenu = (
    entry: { path: string; isDir: boolean },
    e: ReactMouseEvent,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(
      { path: entry.path, isDir: entry.isDir, isRoot: false },
      e.clientX,
      e.clientY,
    );
  };

  const onBackgroundMenu = (e: ReactMouseEvent) => {
    if ((e.target as HTMLElement).closest("input")) return;
    e.preventDefault();
    openMenu({ path: cwd, isDir: true, isRoot: true }, e.clientX, e.clientY);
  };

  useEffect(() => {
    if (!menu) return;
    const onScroll = () => setMenu(null);
    const scrollParent = rootRef.current?.closest(".overflow-y-auto") ?? window;
    scrollParent.addEventListener("scroll", onScroll, true);
    return () => scrollParent.removeEventListener("scroll", onScroll, true);
  }, [menu, rootRef]);

  const pick = (id: string) => {
    if (!menu) return;
    const target = menu.target;
    setMenu(null);
    void runExplorerAction(id, target, actions);
  };

  return {
    menu,
    openMenu,
    closeMenu,
    dismissMenu: () => setMenu(null),
    onItemContextMenu,
    onBackgroundMenu,
    pick,
  };
}
