import {
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  DashboardSquare,
  Inbox,
  PanelLeft,
  GitBranch,
  Plus,
  Search,
  Settings,
  StickyNote,
  Terminal,
  X,
  Zap,
} from "../../shared/ui/icons";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { useLocale } from "../../shared/lib/locale";
import { basename } from "../../platform/tauri/fs";
import { looksLikeProject } from "../../features/projects/model/recents";
import type { HarnessId } from "../../features/sessions/model/session";
import { CwdPicker } from "../../features/projects/ui/CwdPicker";
import { useLockOverscroll } from "../../shared/hooks/useLockOverscroll";
import {
  useAnimatedReorder,
  type ReorderExternalDrop,
} from "../../shared/hooks/useAnimatedReorder";
import { useTabCloseMotion } from "../../features/workspace/hooks/useTabCloseMotion";
import { TabWidthMotion } from "../../shared/ui/TabWidthMotion";
import { FileTypeIcon } from "../../features/files/ui/FileTypeIcon";
import { HarnessIcon } from "../../features/sessions/ui/HarnessIcon";
import { getCurrentWindow } from "../../platform/tauri/window";
import { TerminalSpinner } from "../../features/sessions/ui/TerminalSpinner";
import { TabLabel } from "../../shared/ui/TabLabel";
import { WindowControls } from "../../platform/tauri/WindowControls";
import { titleBarTrailingActions } from "./titleBarActions";
import { ProjectMascot } from "../../features/projects/ui/ProjectMascot";
import { MonoRailMascot } from "../../features/monos/ui/MonoRailMascot";
import {
  MONO_STATUS_KEYS,
  type MonoLook,
  type MonoState,
} from "../../features/monos/model/mono";
import type { Tab } from "../../features/workspace/model/titleTab";
import { IconButton } from "../../shared/ui/IconButton";
import { MOD, SHIFT } from "../../platform/tauri/platform";
import type { RecentProject } from "../../features/projects/model/recents";
import {
  ExplorerMenu,
  type ExplorerMenuItem,
} from "../../features/files/ui/ExplorerMenu";
import {
  paneDropFromPoint,
  setExternalPaneDrop,
  useExternalTitleTabDrop,
} from "../../features/workspace/model/paneDrop";
import type { PaneEdge } from "../../features/workspace/model/layout";
import { APP_VIEW_KEYS } from "../../features/workspace/model/appViewTabs";
import {
  tabCopy,
  tabStripOverflow,
  titleTabClosable,
  titleTabsCanCloseAll,
  titleTabContextCloseIds,
} from "./titleTabPolicy";
export {
  tabCopy,
  tabStripOverflow,
  titleTabClosable,
  titleTabsCanCloseAll,
  titleTabContextCloseIds,
  type TitleTabContextAction,
} from "./titleTabPolicy";
import {
  DevModeIcon,
  MonoViewActions,
  TabVisitNav,
} from "./titleBarControls";
export {
  DevModeLabel,
  DevModeIcon,
  DevModeSlot,
  TabVisitNav,
  MonoViewActions,
} from "./titleBarControls";

const APP_VIEW_ICONS = {
  search: Search,
  inbox: Inbox,
  notes: StickyNote,
  automations: Zap,
};


/** How far below the tab bar a dragged tab must go before it targets a pane. */
const PANE_DROP_PULL = 32;

type Props = {
  tabs: Tab[];
  activeId: string;
  cwd: string;
  /**
   * The Mono filling the main area. It takes the tabs' place, and nothing
   * project-scoped belongs beside it.
   */
  mono?: { look: MonoLook; state: MonoState };
  /**
   * Takes the tabs' place, as the inset layout's Settings does with its
   * breadcrumb and actions.
   */
  content?: ReactNode;
  /** Shows or hides the Mono's overview panel beside its chat. */
  onToggleMonoOverview?: () => void;
  monoOverviewOpen?: boolean;
  onOpenMonoSettings?: () => void;
  /** The full-height Mono panel owns these while it is open. */
  hideWindowControls?: boolean;
  projectRailOpen?: boolean;
  sessionSidebarOpen?: boolean;
  /**
   * Spans the inset layout's outer glass, above the rail and the card, and
   * owns the rail toggle and history navigation in both rail states.
   */
  inset?: boolean;
  /** Inset layout: the right sidebar holding the project tools. */
  rightPanelOpen?: boolean;
  onToggleRightPanel?: () => void;
  /** The working tree has changes; dots the right panel toggle. */
  rightPanelDot?: boolean;
  /** An app view (Search, Inbox, Notes, Automations) is shown, which has no
   * project files beside it. */
  rightPanelUnavailable?: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onToggleSidebar: () => void;
  onToggleSessionSidebar?: () => void;
  onSelect: (id: string) => void;
  onNewTerminal?: () => void;
  /** Inset layout: a new session, from the end of the tabs. Classic: the
      title bar's trailing +. */
  onNewSession?: () => void;
  /** Sidebar closed with a project: Go to File joins the trailing actions. */
  onGoToFile?: () => void;
  onOpenSettings?: () => void;
  onOpenInbox?: () => void;
  onOpenNotes?: () => void;
  onClose: (id: string) => void;
  onCloseMany: (ids: string[], fallbackId: string) => void;
  /** Closes the given tabs, keeping the active one as a blank session. */
  onCloseAll?: (ids: string[]) => void;
  onArchiveTab?: (id: string) => void;
  onDeleteTab?: (id: string) => void;
  onReorder: (ids: string[], movedId?: string) => void;
  onPlaceOnPane?: (tabId: string, targetId: string, edge: PaneEdge) => void;
  onPinFile?: (fileId: string) => void;
  recents?: RecentProject[];
  onSelectProject?: (path: string) => void;
};

function TabHarnesses({
  harnesses,
  busyHarnesses,
  doneHarnesses,
  dimmed,
}: {
  harnesses: HarnessId[];
  busyHarnesses: HarnessId[];
  doneHarnesses: HarnessId[];
  dimmed: boolean;
}) {
  const shown = harnesses.slice(0, 3);
  const extra = harnesses.length - shown.length;
  const opacity = dimmed ? "opacity-55" : "opacity-100";
  const busy = new Set(busyHarnesses);
  const done = new Set(doneHarnesses);

  return (
    <span className="flex shrink-0 items-center">
      {shown.map((harness, i) => {
        const status = busy.has(harness)
          ? "busy"
          : done.has(harness)
            ? "done"
            : "idle";
        return (
          <span
            key={harness}
            data-harness-status={status}
            className={`grid size-3.5 shrink-0 place-items-center ${
              status === "done" ? "opacity-100" : opacity
            } ${i > 0 ? "-ml-0.5" : ""}`}
          >
            {status === "busy" ? (
              <TerminalSpinner className="inline-block w-3.5 select-none text-center text-[11px] leading-none text-accent" />
            ) : status === "done" ? (
              <CheckCircle
                className="size-3.5 shrink-0 text-teal-400"
                strokeWidth={2}
              />
            ) : (
              <HarnessIcon harness={harness} className="size-3.5 shrink-0" />
            )}
          </span>
        );
      })}
      {extra > 0 ? (
        <span
          className={`pl-0.5 text-[10px] leading-none ${dimmed ? "text-content/50" : "text-content"}`}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}

type SortableApi = ReturnType<typeof useAnimatedReorder>;

function TitleTabItem({
  tab,
  active,
  closable,
  canDrag,
  sortable,
  onSelect,
  onClose,
  onPinFile,
  onContextMenu,
  itemRef,
}: {
  tab: Tab;
  active: boolean;
  closable: boolean;
  canDrag: boolean;
  sortable: SortableApi;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onPinFile?: (fileId: string) => void;
  onContextMenu: (id: string, event: ReactMouseEvent<HTMLDivElement>) => void;
  itemRef?: (el: HTMLDivElement | null) => void;
}) {
  const { t } = useLocale();
  const { headline, meta, tooltip } = tabCopy(tab, t);
  const fileIcon = tab.files[0];
  const AppViewIcon = tab.appView ? APP_VIEW_ICONS[tab.appView] : null;
  const accessibleTooltip =
    (tab.doneHarnesses?.length ?? 0) > 0
      ? `${tooltip} · ${t("shell.title.response_complete")}`
      : tooltip;

  return (
    <div
      ref={(el) => {
        sortable.setItemRef(tab.id, el);
        itemRef?.(el);
      }}
      className="reorder-item tab-motion group @container relative flex h-full cursor-default touch-none items-center self-stretch min-w-0 w-full"
      data-tauri-drag-region="false"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onContextMenu(tab.id, event);
      }}
      onMouseDownCapture={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onAuxClick={(event) => {
        if (event.button !== 1 || !closable) return;
        event.preventDefault();
        event.stopPropagation();
        onClose(tab.id);
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if ((event.target as HTMLElement | null)?.closest("[data-no-drag]")) {
          return;
        }
        if (canDrag) sortable.onItemPointerDown(tab.id, event);
      }}
    >
      <button
        type="button"
        title={accessibleTooltip}
        aria-label={accessibleTooltip}
        data-tauri-drag-region="false"
        data-title-tab
        data-title-tab-active={active || undefined}
        onClick={() => {
          if (sortable.consumeClick()) return;
          onSelect(tab.id);
        }}
        onDoubleClick={() => {
          if (tab.previewFileId) onPinFile?.(tab.previewFileId);
        }}
        className={`relative flex h-7.5 min-w-0 flex-1 cursor-default items-center gap-1.5 self-center rounded-md px-2 text-left ${
          closable ? "pr-7" : "pr-2.5"
        } ${
          active
            ? "bg-selection text-content"
            : "text-content/50 hover:bg-content/5 hover:text-content"
        }`}
      >
        {AppViewIcon ? (
          <AppViewIcon className="size-3.5 shrink-0" strokeWidth={1.75} />
        ) : tab.mono ? (
          <MonoRailMascot
            name={tab.mono.mascot}
            color={tab.mono.color}
            status={tab.mono.status}
            className="size-4 shrink-0"
          />
        ) : tab.harnesses.length > 0 ? (
          <TabHarnesses
            harnesses={tab.harnesses}
            busyHarnesses={tab.busyHarnesses}
            doneHarnesses={tab.doneHarnesses ?? []}
            dimmed={!active}
          />
        ) : tab.terminal || !fileIcon ? (
          <Terminal
            className={`size-3.5 shrink-0 ${
              active ? "text-content" : "text-content/55"
            }`}
            strokeWidth={1.75}
          />
        ) : (
          <span className={!active ? "opacity-55" : undefined}>
            <FileTypeIcon name={fileIcon} isDir={false} size={14} />
          </span>
        )}
        {/* Keep two-line tabs compact while leaving room for descenders. */}
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="flex min-w-0 items-center gap-1">
            <TabLabel
              className={`leading-tight ${tab.previewFileId ? "italic" : ""} ${
                meta
                  ? "text-[13px] @min-[11rem]:text-[10px] @min-[11rem]:font-medium"
                  : "text-[13px]"
              }`}
            >
              {headline}
            </TabLabel>
            {tab.dirty ? (
              <span
                className="size-1.5 shrink-0 rounded-full bg-content/70"
                title={t("shell.title.unsaved_changes")}
                aria-label={t("shell.title.unsaved_changes")}
              />
            ) : null}
          </span>
          {meta ? (
            <TabLabel className="hidden text-[10px] leading-tight text-content/45 @min-[11rem]:block">
              {meta}
            </TabLabel>
          ) : null}
        </span>
      </button>
      {closable ? (
        <button
          type="button"
          title={t("shell.title.close_tab")}
          aria-label={t("shell.title.close", { headline })}
          data-no-drag
          data-tauri-drag-region="false"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onClose(tab.id);
          }}
          className="absolute right-1 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-content/50 opacity-0 hover:bg-content/10 hover:text-content group-hover:opacity-100 focus-visible:opacity-100"
        >
          <X className="size-3" strokeWidth={1.75} />
        </button>
      ) : null}
    </div>
  );
}

function TabStripChevron({
  side,
  onClick,
}: {
  side: "left" | "right";
  onClick: () => void;
}) {
  const { t } = useLocale();
  const label = side === "left" ? t("shell.title.scroll_tabs_left") : t("shell.title.scroll_tabs_right");
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      data-tauri-drag-region="false"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onClick}
      className={`absolute top-1/2 z-40 grid size-6.5 -translate-y-1/2 place-items-center rounded-md bg-content/10 backdrop-blur-xl text-content/70 hover:bg-content/15 hover:text-content ${
        side === "left" ? "left-1" : "right-1"
      }`}
    >
      <Icon className="size-3.5" strokeWidth={1.75} />
    </button>
  );
}

/** Back + rail toggle for overlay surfaces when the project rail is closed. */
function TitleBarComponent({
  tabs,
  activeId,
  cwd,
  mono,
  content,
  onToggleMonoOverview,
  monoOverviewOpen = false,
  onOpenMonoSettings,
  hideWindowControls = false,
  projectRailOpen = true,
  sessionSidebarOpen = true,
  inset = false,
  rightPanelOpen = false,
  onToggleRightPanel,
  rightPanelDot = false,
  rightPanelUnavailable = false,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onToggleSidebar,
  onToggleSessionSidebar,
  onSelect,
  onNewTerminal,
  onNewSession,
  onGoToFile,
  onOpenSettings,
  onOpenInbox,
  onOpenNotes,
  onClose,
  onCloseMany,
  onCloseAll,
  onArchiveTab,
  onDeleteTab,
  onReorder,
  onPlaceOnPane,
  onPinFile,
  recents = [],
  onSelectProject,
}: Props) {
  const { t } = useLocale();
  const tabIds = tabs.map((tab) => tab.id);
  const { displayed, tabNodeRef, finishMotion } = useTabCloseMotion(tabs);
  const tabStripRef = useRef<HTMLDivElement | null>(null);
  const paneDropArmed = useRef(false);
  const appTabIds = useRef(new Set<string>());
  appTabIds.current = new Set(
    tabs.filter((tab) => tab.appView || tab.mono).map((tab) => tab.id),
  );
  const externalTabDrop = useMemo<
    ReorderExternalDrop<string> | undefined
  >(() => {
    // A sideways drag sags, so only a deliberate pull below the tab bar
    // targets a pane. Once armed it stays armed until the pointer is back
    // over the tabs.
    const pulledBelowTabs = (event: PointerEvent) => {
      const bottom = tabStripRef.current?.getBoundingClientRect().bottom ?? 0;
      if (event.clientY <= bottom) paneDropArmed.current = false;
      else if (event.clientY >= bottom + PANE_DROP_PULL)
        paneDropArmed.current = true;
      return paneDropArmed.current;
    };
    return onPlaceOnPane
      ? {
          onMove: (tabId, event) => {
            if (appTabIds.current.has(tabId)) return false;
            if (tabId === activeId || !pulledBelowTabs(event)) {
              setExternalPaneDrop(null);
              return false;
            }
            const over = paneDropFromPoint(event.clientX, event.clientY);
            setExternalPaneDrop({
              fromId: tabId,
              overId: over?.id ?? null,
              edge: over?.edge ?? "left",
            });
            return over != null;
          },
          onDrop: (tabId, event) => {
            if (appTabIds.current.has(tabId)) return false;
            if (tabId === activeId || !pulledBelowTabs(event)) return false;
            const over = paneDropFromPoint(event.clientX, event.clientY);
            if (!over) return false;
            onPlaceOnPane(tabId, over.id, over.edge);
            return true;
          },
          onEnd: () => {
            paneDropArmed.current = false;
            setExternalPaneDrop(null);
          },
        }
      : undefined;
  }, [activeId, onPlaceOnPane]);
  const sortable = useAnimatedReorder(tabIds, onReorder, "x", externalTabDrop);
  const paneToTabDrop = useExternalTitleTabDrop();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const setTabStripRef = useCallback(
    (el: HTMLDivElement | null) => {
      tabStripRef.current = el;
      lockOverscroll(el);
    },
    [lockOverscroll],
  );
  const [tabOverflow, setTabOverflow] = useState({ left: false, right: false });
  const [tabMenu, setTabMenu] = useState<{
    tabId: string;
    x: number;
    y: number;
  } | null>(null);
  const syncTabOverflow = useCallback(() => {
    const el = tabStripRef.current;
    const next = el
      ? tabStripOverflow(el.scrollLeft, el.clientWidth, el.scrollWidth)
      : { left: false, right: false };
    setTabOverflow((prev) =>
      prev.left === next.left && prev.right === next.right ? prev : next,
    );
  }, []);
  const scrollTabsBy = useCallback((direction: -1 | 1) => {
    const el = tabStripRef.current;
    if (!el) return;
    const amount = Math.max(el.clientWidth * 0.6, 112);
    el.scrollBy({ left: direction * amount, behavior: "smooth" });
  }, []);
  const activeTabRef = useRef<HTMLDivElement | null>(null);
  const canDrag = tabs.length > 1;

  useEffect(() => {
    if (sortable.draggingId) return;
    activeTabRef.current?.scrollIntoView({
      inline: "nearest",
      block: "nearest",
    });
  }, [activeId, sortable.draggingId]);

  useLayoutEffect(() => {
    const el = tabStripRef.current;
    if (!el) return;
    syncTabOverflow();
    el.addEventListener("scroll", syncTabOverflow, { passive: true });
    const ro = new ResizeObserver(syncTabOverflow);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", syncTabOverflow);
      ro.disconnect();
    };
  }, [syncTabOverflow]);

  useLayoutEffect(() => {
    syncTabOverflow();
  }, [activeId, syncTabOverflow, tabs]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeId),
    [activeId, tabs],
  );
  const systemTitle = useMemo(() => {
    const activeName = activeTab
      ? activeTab.appView
        ? t(APP_VIEW_KEYS[activeTab.appView])
        : activeTab.mono
          ? activeTab.title
          : activeTab.files[0]
            ? basename(activeTab.files[0])
            : activeTab.project
      : "";
    const project = cwd ? basename(cwd) : "";
    if (activeName && project && activeName !== project) {
      return `${activeName} — ${project} — KernelCode`;
    }
    if (project) {
      return `${project} — KernelCode`;
    }
    return "KernelCode";
  }, [activeTab, cwd, t]);

  useEffect(() => {
    document.title = systemTitle;
    try {
      void getCurrentWindow().setTitle(systemTitle).catch(() => undefined);
    } catch {
      // A window that is already gone cannot own the title; nothing to undo.
    }
  }, [systemTitle]);

  const contextTab = tabMenu
    ? tabs.find((tab) => tab.id === tabMenu.tabId)
    : undefined;
  const contextCloseIds = contextTab
    ? {
        others: titleTabContextCloseIds(tabs, contextTab.id, "others"),
        right: titleTabContextCloseIds(tabs, contextTab.id, "right"),
        left: titleTabContextCloseIds(tabs, contextTab.id, "left"),
      }
    : null;
  const contextMenuItems: ExplorerMenuItem[] = contextTab
    ? [
        {
          kind: "item",
          id: "close",
          label: t("shell.title.close_tab"),
          shortcut: `${MOD}W`,
          disabled: !titleTabClosable(contextTab, tabs.length),
        },
        { kind: "sep" },
        {
          kind: "item",
          id: "others",
          label: t("shell.title.close_other_tabs"),
          disabled: contextCloseIds?.others.length === 0,
        },
        {
          kind: "item",
          id: "right",
          label: t("shell.title.close_right_tabs"),
          disabled: contextCloseIds?.right.length === 0,
        },
        {
          kind: "item",
          id: "left",
          label: t("shell.title.close_left_tabs"),
          disabled: contextCloseIds?.left.length === 0,
        },
        ...(onCloseAll
          ? [
              {
                kind: "item" as const,
                id: "all",
                label: t("shell.menu.close_all_tabs"),
                shortcut: `${MOD}${SHIFT}W`,
                disabled: !titleTabsCanCloseAll(tabs),
              },
            ]
          : []),
        ...(contextTab.sessionCount > 0 && (onArchiveTab || onDeleteTab)
          ? [
              { kind: "sep" as const },
              ...(onArchiveTab
                ? [
                    {
                      kind: "item" as const,
                      id: "archive",
                      label: t("shell.tab.archive"),
                      description:
                        contextTab.sessionCount > 1
                          ? t("shell.tab.archive_all", { count: contextTab.sessionCount })
                          : undefined,
                    },
                  ]
                : []),
              ...(onDeleteTab
                ? [
                    {
                      kind: "item" as const,
                      id: "delete",
                      label: t("shell.tab.delete"),
                      description:
                        contextTab.sessionCount > 1
                          ? t("shell.tab.delete_all", { count: contextTab.sessionCount })
                          : undefined,
                      danger: true,
                    },
                  ]
                : []),
            ]
          : []),
      ]
    : [];

  const onPickTabMenu = (id: string) => {
    if (!contextTab || !contextCloseIds) return;
    setTabMenu(null);
    if (id === "close") {
      onClose(contextTab.id);
      return;
    }
    if (id === "archive") {
      onArchiveTab?.(contextTab.id);
      return;
    }
    if (id === "delete") {
      onDeleteTab?.(contextTab.id);
      return;
    }
    if (id === "all") {
      onCloseAll?.(tabIds);
      return;
    }
    if (id === "others" || id === "right" || id === "left") {
      onCloseMany(contextCloseIds[id], contextTab.id);
    }
  };

  const railClosed = !projectRailOpen;
  const showCurrentProject = looksLikeProject(cwd);
  // Until a project is picked, the rail and the sidebar hide, so nothing
  // project-scoped is actionable and the window controls need room.
  const projectless = !showCurrentProject;
  // An open project is labeled in the sidebar, above Sessions / Explorer /
  // Changes. Without a project that sidebar is gone, so the picker stays here.
  // The inset sidebar's header menu switches projects.
  const showProjectButton =
    !inset && railClosed && Boolean(onSelectProject) && !showCurrentProject;
  const showTrailingActions =
    !inset &&
    !mono &&
    projectless &&
    railClosed &&
    Boolean(onOpenInbox || onOpenNotes || onOpenSettings);
  const showRightPanelToggle = inset && Boolean(onToggleRightPanel);
  const trailingActions = titleBarTrailingActions({
    inset,
    mono: !!mono,
    projectless,
    railClosed,
    sessionSidebarOpen,
  });
  // A Mono's own overview holds its changes; app views have none beside them.
  const rightPanelOff = !!mono || rightPanelUnavailable;
  const changesDot = rightPanelDot && !rightPanelOff;
  // Children gate themselves; only the window controls hide in fullscreen.
  const trailingControls = (
    <div className="flex h-full shrink-0 items-stretch">
        {showRightPanelToggle ? (
          // Clear of the window's right edge, like the traffic lights' inset
          // on the left.
          <div className="flex items-center pl-1.5 pr-3">
            <IconButton
              label={
                changesDot
                  ? t("shell.titlebar.toggle_right_sidebar_keys", {
                      keys: `${MOD}${SHIFT}B, ${t("shell.project.uncommitted")}`,
                    })
                  : t("shell.titlebar.toggle_right_sidebar_keys", {
                      keys: `${MOD}${SHIFT}B`,
                    })
              }
              active={rightPanelOpen && !rightPanelOff}
              disabled={rightPanelOff}
              onClick={onToggleRightPanel}
            >
              <span className="relative grid">
                <GitBranch
                  className={`size-3.5 ${changesDot ? "overview-tab-icon-with-dot" : ""}`}
                  strokeWidth={1.75}
                />
                {changesDot ? (
                  <span
                    aria-hidden
                    className="absolute -top-[2px] -right-[2px] size-1.5 rounded-full bg-accent"
                  />
                ) : null}
              </span>
            </IconButton>
          </div>
        ) : null}
        {mono && (onToggleMonoOverview || onOpenMonoSettings) ? (
          <MonoViewActions
            name={mono.look.name}
            overviewOpen={monoOverviewOpen}
            onToggleOverview={onToggleMonoOverview}
            onOpenSettings={onOpenMonoSettings}
            className="px-3"
          />
        ) : null}
        {showTrailingActions ? (
          <div className="flex items-center gap-0.5 px-2">
            {projectless && railClosed && onOpenInbox ? (
              <IconButton label={t("shell.title.inbox")} onClick={onOpenInbox}>
                <Inbox className="size-3.5" strokeWidth={1.75} />
              </IconButton>
            ) : null}
            {projectless && railClosed && onOpenNotes ? (
              <IconButton label={t("shell.title.notes")} onClick={onOpenNotes}>
                <StickyNote className="size-3.5" strokeWidth={1.75} />
              </IconButton>
            ) : null}
            {!projectRailOpen && !showCurrentProject && onOpenSettings ? (
              <IconButton label={t("project.rail.settings_keys", { keys: `${MOD},` })} onClick={onOpenSettings}>
                <Settings className="size-3.5" strokeWidth={1.75} />
              </IconButton>
            ) : null}
          </div>
        ) : null}
        {trailingActions.showGoToFile && onGoToFile ? (
          // Sidebar closed: the chip row is away, so Go to File lives here,
          // like the 0.6.0 line. items-center offsets the icons' plate rows
          // against the window controls under an items-stretch parent.
          <div className="flex items-center px-2">
            <IconButton
              label={`${t("shell.title.go_to_file")} (${MOD}P)`}
              onClick={onGoToFile}
            >
              <Search className="size-3.5" strokeWidth={1.75} />
            </IconButton>
          </div>
        ) : null}
        {trailingActions.showNewSession && onNewSession ? (
          // The chip row no longer carries the + : a named session button
          // sits at the title bar's right edge, before the window controls.
          <div className="flex items-center px-2">
            <IconButton
              label={`${t("shell.title.new_session")} (${MOD}T)`}
              onClick={onNewSession}
            >
              <Plus className="size-3.5" strokeWidth={1.75} />
            </IconButton>
          </div>
        ) : null}
        {!hideWindowControls ? <WindowControls /> : null}
    </div>
  );

  // "deep" drags from anywhere in the subtree. The bare attribute only drags
  // on a direct hit, which left every label and spacer dead. Tauri still
  // exempts buttons, links and inputs on its own.
  return (
    <header
      data-top-chrome
      data-inset-title-bar={inset || undefined}
      className={`flex h-10 shrink-0 select-none items-stretch${
        inset ? "" : " border-b border-stroke"
      }`}
      data-tauri-drag-region="deep"
    >
      {inset ? (
        <div
          data-inset-title-nav
          // As wide as the open rail, so the tabs start over the card.
          // Closed, the tab strip's own inset is gap enough after the arrows.
          className={`flex shrink-0 items-center${sessionSidebarOpen ? " pr-1.5" : ""}`}
          style={{ minWidth: "var(--inset-rail-width, 0px)" }}
        >
          <div
            // Center the toggle over the sidebar's project icon.
            className="w-2.5 shrink-0"
          />
          {onToggleSessionSidebar ? (
            // Hovering the toggle peeks a collapsed sidebar out.
            <span data-sidebar-peek-trigger className="flex">
              <IconButton
                  label={t("shell.titlebar.toggle_sidebar_keys", { keys: `${MOD}B` })}
                onClick={onToggleSessionSidebar}
              >
                <PanelLeft className="size-3.5" strokeWidth={1.75} />
              </IconButton>
            </span>
          ) : null}
          <DevModeIcon />
          {/* History sits at the rail's far edge and follows it as the
              sidebar resizes. */}
          <div className="flex-1" />
          <TabVisitNav
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            onGoBack={onGoBack}
            onGoForward={onGoForward}
          />
        </div>
      ) : null}
      {/* Both the rail and the sidebar step aside without a project, so the
          title bar takes over the rail toggle. */}
      {projectless && railClosed && !inset ? (
        <>
          <div className="flex shrink-0 items-center px-1.5">
            <IconButton
              label={t("shell.titlebar.toggle_sidebar_keys", { keys: `${MOD}B` })}
              onClick={onToggleSidebar}
            >
              <PanelLeft className="size-3.5" strokeWidth={1.75} />
            </IconButton>
          </div>
        </>
      ) : null}
      {!inset &&
      !sessionSidebarOpen &&
      !projectless &&
      onToggleSessionSidebar ? (
        <div className="flex shrink-0 items-center px-1.5">
          <IconButton
            label={t("shell.titlebar.toggle_session_sidebar_keys", { keys: `${MOD}${SHIFT}B` })}
            onClick={onToggleSessionSidebar}
          >
            <DashboardSquare className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        </div>
      ) : null}
      {showProjectButton && onSelectProject ? (
        <CwdPicker
          cwd={cwd}
          recents={recents}
          placement="below"
          onCwdChange={onSelectProject}
          onNewTerminal={onNewTerminal}
          buttonClassName="flex h-full min-w-0 max-w-64 shrink items-center gap-2 px-6 text-left text-sm font-medium leading-tight"
        >
          <span className="min-w-0 truncate text-content/50">{t("shell.title.no_project")}</span>
        </CwdPicker>
      ) : null}

      <div
        className={`flex min-w-0 flex-1 items-stretch${
          showProjectButton && !inset ? " border-l border-stroke" : ""
        }`}
      >
        {content ? (
          content
        ) : mono && !inset ? (
          <MonoTitle look={mono.look} state={mono.state} />
        ) : (
          <div
            className="relative h-full min-w-0 flex-1 overflow-hidden"
            onWheel={(event) => {
              const el = tabStripRef.current;
              if (!el || el.scrollWidth <= el.clientWidth) return;
              if (event.deltaX === 0 && event.deltaY !== 0) {
                el.scrollLeft += event.deltaY;
              }
            }}
          >
            {tabOverflow.left ? (
              <TabStripChevron side="left" onClick={() => scrollTabsBy(-1)} />
            ) : null}
            {tabOverflow.right ? (
              <TabStripChevron side="right" onClick={() => scrollTabsBy(1)} />
            ) : null}
            <div
              ref={setTabStripRef}
              data-title-tab-strip
              className="scrollbar-none flex h-full min-w-0 cursor-default items-center gap-0.5 overflow-x-auto overflow-y-hidden overscroll-none pl-1.5 pr-2.5"
            >
              {displayed.map((entry) => {
                const tab = entry.item;
                const shell = (
                  <div
                    ref={entry.closing ? undefined : tabNodeRef(tab.id)}
                    className={
                      entry.closing || entry.opening
                        ? "relative flex h-full w-full min-w-0 overflow-hidden items-center"
                        : "relative flex h-full w-56 min-w-36 shrink cursor-default items-center"
                    }
                    data-title-tab-id={entry.closing ? undefined : tab.id}
                    data-tab-slot-id={entry.closing ? undefined : tab.id}
                    data-tauri-drag-region="false"
                  >
                    {!entry.closing && paneToTabDrop?.targetTabId === tab.id ? (
                      <span
                        data-pane-tab-drop-hint
                        className={`pointer-events-none absolute inset-y-1 z-50 w-0.5 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)] ${
                          paneToTabDrop.position === "before"
                            ? "left-0"
                            : "right-0"
                        }`}
                      />
                    ) : null}
                    <TitleTabItem
                      tab={tab}
                      active={!entry.closing && tab.id === activeId}
                      closable={
                        !entry.closing && titleTabClosable(tab, tabs.length)
                      }
                      canDrag={!entry.closing && canDrag}
                      sortable={sortable}
                      onSelect={onSelect}
                      onClose={onClose}
                      onPinFile={onPinFile}
                      onContextMenu={(tabId, event) =>
                        setTabMenu({
                          tabId,
                          x: event.clientX,
                          y: event.clientY,
                        })
                      }
                      itemRef={
                        !entry.closing && tab.id === activeId
                          ? (el) => {
                              activeTabRef.current = el;
                            }
                          : undefined
                      }
                    />
                  </div>
                );
                if (entry.closing || entry.opening) {
                  return (
                    <TabWidthMotion
                      key={tab.id}
                      phase={entry.closing ? "closing" : "opening"}
                      width={entry.width}
                      onFinish={() => finishMotion(tab.id)}
                    >
                      {shell}
                    </TabWidthMotion>
                  );
                }
                return (
                  <div key={tab.id} className="contents">
                    {shell}
                  </div>
                );
              })}
              {inset && onNewSession ? (
                // Sized and plated like an inactive tab beside it. Classic
                // keeps the + at the title bar's right edge instead.
                <button
                  type="button"
                  title={t("shell.titlebar.new_session_keys", { keys: `${MOD}T` })}
                  aria-label={t("shell.titlebar.new_session_keys", { keys: `${MOD}T` })}
                  data-tauri-drag-region="false"
                  onClick={onNewSession}
                  className="ml-0.5 grid size-7.5 shrink-0 cursor-default place-items-center rounded-md bg-content/4 text-content/50 opacity-65 hover:bg-content/7 hover:text-content hover:opacity-100 focus-visible:opacity-100"
                >
                  <Plus className="size-3.5" strokeWidth={1.75} />
                </button>
              ) : null}
            </div>
          </div>
        )}

        {!content && !tabs.length ? (
          // Only the flap when there is nothing else at all: no tabs, no
          // project, nothing. A named window never shows the middle title;
          // the chip row already names it (matches the 0.6.0 line).
          <div className="flex min-w-0 flex-1 items-center justify-center px-4">
            <span className="pointer-events-none truncate text-[11.5px] font-medium text-content/40 select-none">
              {systemTitle}
            </span>
          </div>
        ) : null}
        {trailingControls}
      </div>
      {tabMenu && contextTab ? (
        <ExplorerMenu
          x={tabMenu.x}
          y={tabMenu.y}
          width={244}
          items={contextMenuItems}
          ariaLabel={`${t("shell.title.tab_actions")} ${tabCopy(contextTab, t).headline}`}
          onPick={onPickTabMenu}
          onClose={() => setTabMenu(null)}
        />
      ) : null}
    </header>
  );
}

export const TitleBar = memo(TitleBarComponent);

/** In a Mono's view the title bar names it and shows its status. */
function MonoTitle({ look, state }: { look: MonoLook; state: MonoState }) {
  const { t } = useLocale();
  return (
    <div
      data-mono-title
      className="flex min-w-0 flex-1 items-center gap-2 px-4"
    >
      <ProjectMascot
        project={look.name}
        name={look.mascot}
        color={look.color}
        active={state.status === "working"}
        className="size-4 shrink-0"
      />
      <span className="min-w-0 truncate text-[13px] font-medium text-content">
        {look.name}
      </span>
      <span
        data-mono-status={state.status}
        className={`shrink-0 text-[12px] ${
          state.status === "needs-you" ? "text-accent" : "text-content/45"
        }`}
      >
        {t(MONO_STATUS_KEYS[state.status])}
      </span>
    </div>
  );
}
