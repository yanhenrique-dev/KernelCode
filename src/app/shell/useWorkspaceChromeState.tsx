import type { WorkspaceBootstrapState } from "./useWorkspaceBootstrap";

import { useRightPanelState } from "../hooks/useRightPanelState";
import { useAppNotices } from "../hooks/useAppNotices";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import type { OrchestrationWorkerDetail } from "../../features/orchestration/ui/OrchestrationActions";
import { useCallback } from "react";
import { useLayoutEffect } from "react";
import { useRef } from "react";
import { useState } from "react";
import { useSyncExternalStore } from "react";
import type { ChatSlide } from "../../shared/lib/chatSlide";
import { setTopChromeInset } from "../../shared/lib/topChromeInset";
import type { AppView } from "../../features/workspace/model/appViewTabs";
import { applyInsetLayout } from "../../features/settings/model/appearance";
import { INSET_LAYOUT_DEFAULT } from "../../features/settings/model/appearance";
import { loadInsetLayout } from "../../features/settings/model/appearance";
import { subscribeInsetLayout } from "../../features/settings/model/appearance";
import { monosSnapshot } from "../../features/monos/model/mono";
import { subscribeMonos } from "../../features/monos/model/mono";
import { loadLiveAgentsEnabled } from "../../features/settings/model/settings";
import { loadNotesEnabled } from "../../features/settings/model/settings";
import { loadMonosEnabled } from "../../features/settings/model/settings";
import { subscribeMonosEnabled } from "../../features/settings/model/settings";
import { subscribeLiveAgentsEnabled } from "../../features/settings/model/settings";
import { subscribeNotesEnabled } from "../../features/settings/model/settings";

export function useWorkspaceChromeState(state: WorkspaceBootstrapState) {
  const {
    fullscreen,
    inboxViewOpen,
    installedUpdate,
    searchViewOpen,
    tabs,
  } = state;

  const openingInboxSessions = useRef(new Map<string, Promise<string>>());
  const [notesViewOpen, setNotesViewOpen] = useState(false);
  const [automationsViewOpen, setAutomationsViewOpen] = useState(false);
  const [openAppViews, setOpenAppViews] = useState<AppView[]>([]);
  // Monos open as title tabs in the inset layout, by Mono id.
  const [openMonoTabs, setOpenMonoTabs] = useState<string[]>([]);
  const [titleTabOrder, setTitleTabOrder] = useState(() =>
    tabs.map((tab) => tab.id),
  );
  const activeAppView: AppView | undefined = searchViewOpen
    ? "search"
    : inboxViewOpen
      ? "inbox"
      : notesViewOpen
        ? "notes"
        : automationsViewOpen
          ? "automations"
          : undefined;
  const [inspectedWorkerId, setInspectedWorkerId] = useState<string | null>(
    null,
  );
  // Set while the lead's tab is still opening; the agent tab lands on the
  // commit that brings it in.
  const [workerDetailRequest, setWorkerDetailRequest] = useState<{
    leadId: string;
    workers: OrchestrationWorkerDetail[];
  } | null>(null);
  const orchestrationRuns = useSyncExternalStore(
    orchestrator.subscribe,
    orchestrator.snapshot,
    orchestrator.snapshot,
  );
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
    () => true,
  );
  const liveAgentsEnabled = useSyncExternalStore(
    subscribeLiveAgentsEnabled,
    loadLiveAgentsEnabled,
    () => true,
  );

  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const [insetRailHost, setInsetRailHost] = useState<HTMLDivElement | null>(
    null,
  );
  const {
    updateNotice,
    setUpdateNotice,
    whatsNewVersion,
    setWhatsNewVersion,
    whatsNewVersionRef,
    failedProjectRemoval,
    setFailedProjectRemoval,
  } = useAppNotices(installedUpdate);
  // Where Settings puts its breadcrumb and actions in the inset title bar.
  const [settingsHeaderHost, setSettingsHeaderHost] =
    useState<HTMLDivElement | null>(null);
  const insetLayoutRef = useRef(insetLayout);
  insetLayoutRef.current = insetLayout;
  // Fullscreen drops the menu bar but keeps the title bar in the body, so
  // floating viewport overlays need the remaining chrome height. The store is
  // shared by the toast stack and the usage popover; outside fullscreen it
  // stays zero so the windowed layering is unchanged.
  useLayoutEffect(() => {
    const measure = () => {
      if (!fullscreen) {
        setTopChromeInset(0);
        return;
      }
      const bars = [
        ...document.querySelectorAll<HTMLElement>("[data-top-chrome]"),
      ];
      const bottom = bars.reduce(
        (max, bar) => Math.max(max, bar.getBoundingClientRect().bottom),
        0,
      );
      setTopChromeInset(bottom);
    };
    measure();
    const bars = [
      ...document.querySelectorAll<HTMLElement>("[data-top-chrome]"),
    ];
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    for (const bar of bars) observer?.observe(bar);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [fullscreen]);
  // The inset layout's project tools beside the card.
  const {
    host: rightPanelHost,
    setHost: setRightPanelHost,
    open: rightPanelOpen,
    tab: rightPanelTab,
    closing: rightPanelClosing,
    setClosing: setRightPanelClosing,
    show: showRightPanel,
    toggle: onToggleRightPanel,
    resize: rightPanelResize,
    panelRef: rightPanelRef,
    setRef: setRightPanelRef,
  } = useRightPanelState();
  const rightPanelAnimation = useRef<Animation | null>(null);
  const endRightPanelTransition = useRef<(() => void) | null>(null);
  const rightPanelWasOpen = useRef(rightPanelOpen);
  // The chat columns walked across the pane for the length of the slide.
  const rightPanelChatSlide = useRef<ChatSlide | null>(null);
  const releaseRightPanelChat = useCallback(() => {
    rightPanelChatSlide.current?.release();
    rightPanelChatSlide.current = null;
  }, []);
  useLayoutEffect(() => {
    applyInsetLayout(insetLayout);
  }, [insetLayout]);
  // The title bar's navigation spans the open rail, so its tabs line up with
  // the card. Written straight to the shell to follow a rail drag per frame.
  useLayoutEffect(() => {
    const host = insetRailHost;
    const shell = host?.closest<HTMLElement>(".inset-shell");
    if (!host || !shell) return;
    const sync = () =>
      shell.style.setProperty("--inset-rail-width", `${host.offsetWidth}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    return () => {
      observer.disconnect();
      shell.style.removeProperty("--inset-rail-width");
    };
  }, [insetRailHost]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const monosEnabled = useSyncExternalStore(
    subscribeMonosEnabled,
    loadMonosEnabled,
    () => true,
  );
  const monosSnap = useSyncExternalStore(subscribeMonos, monosSnapshot);

  return {
    ...state,
    openingInboxSessions,
    notesViewOpen,
    setNotesViewOpen,
    automationsViewOpen,
    setAutomationsViewOpen,
    openAppViews,
    setOpenAppViews,
    openMonoTabs,
    setOpenMonoTabs,
    titleTabOrder,
    setTitleTabOrder,
    activeAppView,
    inspectedWorkerId,
    setInspectedWorkerId,
    workerDetailRequest,
    setWorkerDetailRequest,
    orchestrationRuns,
    notesEnabled,
    liveAgentsEnabled,
    insetLayout,
    setInsetRailHost,
    updateNotice,
    setUpdateNotice,
    whatsNewVersion,
    setWhatsNewVersion,
    whatsNewVersionRef,
    failedProjectRemoval,
    setFailedProjectRemoval,
    settingsHeaderHost,
    setSettingsHeaderHost,
    insetLayoutRef,
    rightPanelHost,
    setRightPanelHost,
    rightPanelOpen,
    rightPanelTab,
    rightPanelClosing,
    setRightPanelClosing,
    showRightPanel,
    onToggleRightPanel,
    rightPanelResize,
    rightPanelRef,
    setRightPanelRef,
    rightPanelAnimation,
    endRightPanelTransition,
    rightPanelWasOpen,
    rightPanelChatSlide,
    releaseRightPanelChat,
    settingsOpen,
    setSettingsOpen,
    monosEnabled,
    monosSnap,
  };
}


export type WorkspaceChromeState = ReturnType<typeof useWorkspaceChromeState>;
