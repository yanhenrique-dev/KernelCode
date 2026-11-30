import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  loadRightPanelTabOrder,
  loadSidebarTabOrder,
  saveRightPanelTabOrder,
  saveSidebarTabOrder,
  type RightPanelTab,
} from "../../features/settings/model/appearance";
import { useDragResize } from "../../shared/hooks/useDragResize";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import { looksLikeProject } from "../../features/projects/model/recents";
import { monosSnapshot, subscribeMonos } from "../../features/monos/model/mono";
import { useSidebarSurfaces } from "./useSidebarSurfaces";
import { useSidebarSpaces } from "./useSidebarSpaces";
import { useProjectMenu } from "./useProjectMenu";
import { takeProjectStep } from "./projectStep";
import { readSidebarWidth, rememberSidebarWidth } from "./sidebarWidthMemory";
import {
  EMPTY_RECENTS,
  SIDEBAR_MAX_WIDTH,
  type SidebarProps,
  type SidebarTab,
} from "./SidebarProps";
import type { SidebarSessionModel } from "./useSidebarSessionModel";

const MIN_WIDTH = 260;
/** The inset sidebar's one-line rows stay legible narrower. */
const INSET_MIN_WIDTH = 200;
const DEFAULT_WIDTH = 260;

type Options = {
  props: SidebarProps;
  model: SidebarSessionModel;
  pendingFirstLoad: boolean;
  activeListedSessionId?: string;
};

/**
 * The sidebar's chrome: its width and drag handle, tab order, temporary
 * drawer/peek surfaces, rail visibility, project menu and inset project spaces.
 */
export function useSidebarChrome({
  props,
  model,
  pendingFirstLoad,
  activeListedSessionId,
}: Options) {
  const {
    cwd,
    recents = EMPTY_RECENTS,
    inset = false,
    open,
    tab,
    onSelectProject,
    onOpenProject,
    onRemoveProject,
    onOpenNotificationSettings,
    projectRailOpen = true,
    compactProjectRail = true,
    settingsOpen = false,
    monos,
    monoViewActive = false,
    searchActive = false,
    inboxActive = false,
    notesActive = false,
    automationsActive = false,
  } = props;

  const minWidth = inset ? INSET_MIN_WIDTH : MIN_WIDTH;
  const resize = useDragResize({
    min: minWidth,
    max: () => Math.min(SIDEBAR_MAX_WIDTH, Math.floor(window.innerWidth * 0.5)),
    defaultWidth: DEFAULT_WIDTH,
    initial: readSidebarWidth(DEFAULT_WIDTH),
    onCommit: (next) => {
      rememberSidebarWidth(next);
    },
  });
  const { setPaneWidth: setSidebarWidth, setPaneRef } = resize;
  const railSharedWidth = useMemo(
    () => ({
      width: resize.width,
      min: minWidth,
      max: () =>
        Math.min(SIDEBAR_MAX_WIDTH, Math.floor(window.innerWidth * 0.5)),
      onCommit: (next: number) => {
        rememberSidebarWidth(next);
        setSidebarWidth(next);
      },
    }),
    [resize.width, minWidth, setSidebarWidth],
  );
  const [tabOrder, setTabOrder] = useState<SidebarTab[]>(loadSidebarTabOrder);
  const [rightTabOrder, setRightTabOrder] = useState<RightPanelTab[]>(
    loadRightPanelTabOrder,
  );
  const visibleTabs = useMemo(
    () =>
      tabOrder.filter(
        (itemId): itemId is Exclude<SidebarTab, "inbox"> => itemId !== "inbox",
      ),
    [tabOrder],
  );
  const onReorderTabs = (ids: SidebarTab[]) => {
    const reordered = new Set(ids);
    let index = 0;
    const next = tabOrder.map((itemId) =>
      reordered.has(itemId) ? ids[index++] : itemId,
    );
    setTabOrder(next);
    saveSidebarTabOrder(next);
  };
  const onReorderRightTabs = (tabs: RightPanelTab[]) => {
    setRightTabOrder(tabs);
    saveRightPanelTabOrder(tabs);
  };
  const sortable = useAnimatedReorder(visibleTabs, onReorderTabs);

  const showProjectRail = Boolean(onSelectProject && onOpenProject);
  // Settings live in the rail slot, so they keep it visible even when the
  // project rail itself is collapsed.
  const railVisible = showProjectRail && (projectRailOpen || settingsOpen);
  // Keep the full rail mounted after its first reveal so reopening does not
  // recreate every project row and restart their Git-stat subscriptions.
  const railMounted = useRef(railVisible);
  if (railVisible) railMounted.current = true;
  const compactRailVisible =
    compactProjectRail && showProjectRail && !railVisible;
  const inProject = looksLikeProject(cwd);
  const showSidebarFooter = !projectRailOpen;
  const otherViewActive =
    searchActive ||
    inboxActive ||
    notesActive ||
    automationsActive ||
    settingsOpen;
  // A remembered Mono sits underneath these views; select it only while visible.
  const railMonos = monos
    ? { ...monos, activeId: otherViewActive ? undefined : monos.activeId }
    : undefined;
  // Likewise the session they cover stays current but isn't shown selected.
  const highlightedSessionId =
    otherViewActive || monoViewActive ? undefined : activeListedSessionId;
  // The inset sidebar holds the links to search, inbox, notes and
  // automations, and lets new users open their first project and Settings.
  // It stays available without a project; only settings take its place.
  // The classic sidebar only has project-scoped tools and sessions.
  const sidebarAvailable = inset
    ? !settingsOpen
    : !otherViewActive && !monoViewActive && inProject;
  const sidebarVisible = open && sidebarAvailable;
  // With the sidebar collapsed beside the compact rail, its tab shortcuts
  // open the sidebar temporarily until the user clicks away.
  const {
    drawerMode,
    setDrawerOpen,
    drawerRef,
    drawerVisible,
    drawerClosing,
    drawerRendered,
    peekRef,
    peekBackdropRef,
    peekClosing,
    peekRendered,
    panelOpen,
  } = useSidebarSurfaces({
    inset,
    open,
    sidebarAvailable,
    compactRailVisible,
  });

  const [insetInboxMenu, setInsetInboxMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const insetInboxTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!inset || !panelOpen || !sidebarAvailable) setInsetInboxMenu(null);
  }, [inset, panelOpen, sidebarAvailable]);
  const headerProjectMenu = useProjectMenu({
    onRemoveProject,
    onOpenNotificationSettings,
    onOpen: () => setInsetInboxMenu(null),
    // Only the inset layout uses this menu, and it has no project rail.
    railOptions: false,
  });
  const { spaceProjects, slideRefs, projectSwipeRef } = useSidebarSpaces({
    inset,
    cwd,
    recents,
    onSelectProject,
    pendingFirstLoad,
    takeProjectStep,
  });
  const setSidebarRef = useCallback(
    (el: HTMLElement | null) => {
      setPaneRef(el);
      projectSwipeRef(el);
    },
    [setPaneRef, projectSwipeRef],
  );

  const onCompactTabPick = (itemId: SidebarTab) => {
    if (drawerMode) {
      setDrawerOpen(!(drawerVisible && tab === itemId));
    }
    props.onTabChange(itemId);
  };

  useSyncExternalStore(subscribeMonos, monosSnapshot);

  return {
    resize,
    minWidth,
    railSharedWidth,
    visibleTabs,
    sortable,
    rightTabOrder,
    onReorderRightTabs,
    showProjectRail,
    railVisible,
    railMounted: railMounted.current,
    compactRailVisible,
    inProject,
    showSidebarFooter,
    otherViewActive,
    railMonos,
    highlightedSessionId,
    sidebarAvailable,
    sidebarVisible,
    drawerMode,
    setDrawerOpen,
    drawerRef,
    drawerVisible,
    drawerClosing,
    drawerRendered,
    peekRef,
    peekBackdropRef,
    peekClosing,
    peekRendered,
    panelOpen,
    headerProjectMenu,
    insetInboxMenu,
    setInsetInboxMenu,
    insetInboxTrigger,
    spaceProjects,
    slideRefs,
    setSidebarRef,
    onCompactTabPick,
    hasUnseenFinished: model.hasUnseenFinished,
  };
}

export type SidebarChrome = ReturnType<typeof useSidebarChrome>;
