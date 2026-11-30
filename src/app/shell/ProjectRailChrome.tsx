import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type RefObject,
} from "react";
import { InboxNotificationMenu } from "../../features/inbox/ui/InboxNotificationMenu";
import {
  PROJECT_RAIL_WIDTH_MAX,
  PROJECT_RAIL_WIDTH_MIN,
} from "../../features/settings/model/appearance";
import { DevModeSlot, TabVisitNav } from "./titleBarControls";
import { useProjectMenu } from "./useProjectMenu";

type HeaderProps = {
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  settingsOpen: boolean;
  onTogglePanel?: () => void;
};

/** The rail's top row when it owns the title bar controls. */
export function ProjectRailHeader({
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  settingsOpen,
  onTogglePanel,
}: HeaderProps) {
  return (
    <div
      className="flex h-10 shrink-0 select-none items-center pr-1.5"
      data-tauri-drag-region="deep"
    >
      <DevModeSlot />
      <TabVisitNav
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={onGoBack}
        onGoForward={onGoForward}
        onTogglePanel={settingsOpen ? undefined : onTogglePanel}
        panelActive
      />
    </div>
  );
}

type MenuOptions = {
  visible: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  projectPaths: string[];
  onRemoveProject?: (path: string, options: { purgeData: boolean }) => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
};

/**
 * The project and Inbox menus parked over the rail, plus the triggers that
 * point them at the clicked row and restore focus when they close.
 */
export function useProjectRailMenus({
  visible,
  scrollRef,
  projectPaths,
  onRemoveProject,
  onOpenNotificationSettings,
}: MenuOptions) {
  const [inboxMenu, setInboxMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const projectMenu = useProjectMenu({
    onRemoveProject,
    onOpenNotificationSettings,
    onOpen: () => setInboxMenu(null),
  });
  const menuTrigger = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (visible) return;
    projectMenu.dismiss();
    setInboxMenu(null);
  }, [visible]);

  useEffect(() => {
    if (!projectMenu.isOpen) return;
    const onScroll = () => projectMenu.close();
    const scrollParent = scrollRef.current ?? window;
    scrollParent.addEventListener("scroll", onScroll, true);
    return () => scrollParent.removeEventListener("scroll", onScroll, true);
  }, [projectMenu.isOpen]);

  const openProjectContextMenu = (
    path: string,
    event: MouseEvent<HTMLElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.querySelector<HTMLButtonElement>("button")?.focus();
    projectMenu.open(path, event.clientX, event.clientY);
  };

  const openInboxMenu = (x: number, y: number) => {
    menuTrigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    projectMenu.close();
    setInboxMenu({ x, y });
  };

  const overlay = (
    <>
      {visible ? projectMenu.element : null}
      {visible && inboxMenu ? (
        <InboxNotificationMenu
          {...inboxMenu}
          projectPaths={projectPaths}
          onOpenSettings={onOpenNotificationSettings}
          onClose={() => {
            setInboxMenu(null);
            menuTrigger.current?.focus();
          }}
        />
      ) : null}
    </>
  );

  return { projectMenu, openProjectContextMenu, openInboxMenu, overlay };
}

type ResizeHandleProps = {
  headerless: boolean;
  width: number;
  dragging: boolean;
  label: string;
  onPointerDown: NonNullable<ComponentProps<"div">["onPointerDown"]>;
  onDoubleClick: NonNullable<ComponentProps<"div">["onDoubleClick"]>;
};

/** The vertical rail-width handle at the rail's trailing edge. */
export function ProjectRailResizeHandle({
  headerless,
  width,
  dragging,
  label,
  onPointerDown,
  onDoubleClick,
}: ResizeHandleProps) {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={PROJECT_RAIL_WIDTH_MIN}
      aria-valuemax={PROJECT_RAIL_WIDTH_MAX}
      className={`absolute inset-y-0 -right-px z-10 w-1.5 cursor-col-resize touch-none ${
        headerless ? "" : dragging ? "bg-content/15" : "hover:bg-content/10"
      }`}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
    />
  );
}
