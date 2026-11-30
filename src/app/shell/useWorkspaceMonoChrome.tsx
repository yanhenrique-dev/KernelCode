import type { WorkspaceMonoViewsState } from "./useWorkspaceMonoViews";

import { MonoSettingsOverlay } from "../overlays/MonoSettingsOverlay";
import { useCallback } from "react";
import { useLayoutEffect } from "react";
import { useMemo } from "react";
import { useStableValue } from "../../shared/hooks/useStableValue";
import { beginLayoutTransition } from "../../shared/lib/layoutTransition";
import { slideChatWidths } from "../../shared/lib/chatSlide";
import { useProjectDiffStats } from "../../features/source-control/hooks/useProjectDiffStats";
import { isLocalProject } from "../../features/projects/model/recents";
import { looksLikeProject } from "../../features/projects/model/recents";
import { isMonoSession } from "../../features/monos/model/mono";
import { listMonos } from "../../features/monos/model/mono";
import { monoLook } from "../../features/monos/model/mono";
import { monoState } from "../../features/monos/model/mono";
import type { MonoState } from "../../features/monos/model/mono";

export function useWorkspaceMonoChrome(state: WorkspaceMonoViewsState) {
  const {
    activeAppView,
    automationsViewOpen,
    closeMonoView,
    collapsedProjectRailMode,
    endRightPanelTransition,
    gitCwd,
    inboxViewOpen,
    insetLayout,
    monoActivityShownTurnId,
    monoCovers,
    monoLaunchedSessions,
    monoOverviewOpen,
    monoReplies,
    monoSettingsFor,
    monoShownSessionActive,
    monoViewId,
    monoViewIdRef,
    monoViewMono,
    monoViewSession,
    monosEnabled,
    monosSnap,
    notesViewOpen,
    onCommitMonoChanges,
    onCreateMono,
    onDeleteMono,
    onModelChange,
    onModelSettingsChange,
    onNew,
    onOpenMono,
    onOpenMonoArtifact,
    onOpenMonoDiff,
    onOpenMonoSession,
    onOpenMonoViewSettings,
    onResetMono,
    onRuntimeModeChange,
    onShowMonoActivity,
    onToggleMonoOverview,
    onToggleRightPanel,
    promptableSessions,
    releaseRightPanelChat,
    rightPanelAnimation,
    rightPanelChatSlide,
    rightPanelClosing,
    rightPanelOpen,
    rightPanelRef,
    rightPanelToggleRef,
    rightPanelWasOpen,
    searchViewOpen,
    sessions,
    setMonoSettingsFor,
    setRightPanelClosing,
    settingsOpen,
    shownMonoSessionId,
    sidebarCwd,
    t,
  } = state;

  const monoSettingsDialog = (
    <MonoSettingsOverlay
      open={monoCovers && monoSettingsFor === monoViewMono?.id}
      mono={monoViewMono}
      session={monoViewSession}
      t={t}
      onModelChange={onModelChange}
      onModelSettingsChange={onModelSettingsChange}
      onRuntimeModeChange={onRuntimeModeChange}
      onReset={onResetMono}
      onClose={() => setMonoSettingsFor(null)}
    />
  );
  const monoRailState = useMemo(() => {
    const states = new Map<string, MonoState>();
    const unseen = new Map<string, number>();
    for (const mono of listMonos()) {
      const session = mono.sessionId
        ? sessions.find((entry) => entry.id === mono.sessionId)
        : undefined;
      if (session) states.set(mono.id, monoState(session, t));
      const count = mono.sessionId
        ? monoReplies.counts.get(mono.sessionId)
        : undefined;
      if (count) unseen.set(mono.id, count);
    }
    return { states, unseen };
    // The roster is read through its snapshot.
  }, [monosSnap, sessions, monoReplies.counts]);
  const monoRail = useStableValue(monoRailState);
  const busyProjectPaths = useStableValue(
    promptableSessions.flatMap((session) =>
      session.busy && session.cwd ? [session.cwd] : [],
    ),
  );
  const onOpenRailMono = useCallback(
    (monoId: string) => void onOpenMono(monoId),
    [onOpenMono],
  );
  const onDeleteRailMono = useCallback(
    (monoId: string) => void onDeleteMono(monoId),
    [onDeleteMono],
  );
  // The memoized sidebar only skips a streamed batch if this keeps identity.
  const sidebarMonos = useMemo(
    () =>
      monosEnabled
        ? {
            activeId: monoViewMono?.id,
            states: monoRail.states,
            unseenCounts: monoRail.unseen,
            onOpen: onOpenRailMono,
            onCreate: onCreateMono,
            onDelete: onDeleteRailMono,
          }
        : undefined,
    [
      monosEnabled,
      monoViewMono?.id,
      monoRail,
      onOpenRailMono,
      onCreateMono,
      onDeleteRailMono,
    ],
  );
  const chromeSurfaceOpen =
    searchViewOpen ||
    settingsOpen ||
    inboxViewOpen ||
    notesViewOpen ||
    automationsViewOpen;
  const compactProjectRail = collapsedProjectRailMode === "compact";
  // The inset layout keeps its tabs across the top of the window at all
  // times, with the rail and the card below them.
  const titleBarSpansWindow = insetLayout;
  const titleBarInBody = !insetLayout;
  // Matches when the sidebar portals Explorer or Changes into the panel.
  const insetRightPanelShown =
    insetLayout &&
    (rightPanelOpen || rightPanelClosing) &&
    !settingsOpen &&
    !monoCovers &&
    !activeAppView &&
    looksLikeProject(sidebarCwd);
  // The right panel grows from the card's edge and pushes the workspace. Its
  // own contents keep their full width and ride its edge.
  // A reversal mid-slide starts from wherever the width currently is.
  useLayoutEffect(() => {
    const toggled = rightPanelWasOpen.current !== rightPanelOpen;
    rightPanelWasOpen.current = rightPanelOpen;
    const pane = rightPanelRef.current;
    const content = pane?.firstElementChild;
    if (!toggled || !pane || !(content instanceof HTMLElement)) return;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const animate =
      insetRightPanelShown &&
      typeof pane.animate === "function" &&
      !reduceMotion;
    const current = pane.getBoundingClientRect().width;
    const from = rightPanelAnimation.current || !rightPanelOpen ? current : 0;
    rightPanelAnimation.current?.cancel();
    rightPanelAnimation.current = null;
    endRightPanelTransition.current?.();
    endRightPanelTransition.current = null;
    releaseRightPanelChat();
    if (!animate) {
      content.style.width = "";
      if (!rightPanelOpen) setRightPanelClosing(false);
      return;
    }
    // The committed width; a running slide only overrides it. Only the
    // width is pinned: the column still stretches the contents to full
    // height, so the panel's scrolling content stays put while it slides.
    const full = parseFloat(pane.style.width) || pane.offsetWidth;
    content.style.width = `${full}px`;
    endRightPanelTransition.current = beginLayoutTransition();
    const duration = rightPanelOpen ? 240 : 200;
    const easing = "cubic-bezier(0.32, 0.72, 0, 1)";
    // The chat resizes across the same slide, so the text settles while the
    // panel is still travelling instead of after it stops.
    const row = pane.parentElement;
    if (row)
      rightPanelChatSlide.current = slideChatWidths(row, {
        opening: rightPanelOpen,
        panelWidth: full,
        duration,
        easing,
      });
    const animation = pane.animate(
      [{ width: `${from}px` }, { width: `${rightPanelOpen ? full : 0}px` }],
      { duration, easing, fill: "forwards" },
    );
    rightPanelAnimation.current = animation;
    animation.onfinish = () => {
      if (rightPanelAnimation.current !== animation) return;
      if (rightPanelOpen) {
        animation.cancel();
        rightPanelAnimation.current = null;
        endRightPanelTransition.current?.();
        endRightPanelTransition.current = null;
        content.style.width = "";
        releaseRightPanelChat();
      } else {
        setRightPanelClosing(false);
      }
    };
  }, [releaseRightPanelChat, rightPanelOpen, rightPanelRef]);
  // A slid-out panel holds its last frame until it is hidden, in the same
  // commit, so it never flashes back in place.
  useLayoutEffect(() => {
    if (rightPanelClosing || rightPanelOpen) return;
    rightPanelAnimation.current?.cancel();
    rightPanelAnimation.current = null;
    endRightPanelTransition.current?.();
    endRightPanelTransition.current = null;
    const content = rightPanelRef.current?.firstElementChild;
    if (content instanceof HTMLElement) {
      content.style.width = "";
    }
    releaseRightPanelChat();
  }, [releaseRightPanelChat, rightPanelClosing, rightPanelOpen, rightPanelRef]);
  // The same shared stats the sidebar's Changes tab reads, so the toggle
  // that opens it can carry its dot.
  const showRightPanelToggle =
    insetLayout && !settingsOpen && looksLikeProject(sidebarCwd);
  rightPanelToggleRef.current =
    showRightPanelToggle && !(monoCovers && monoViewMono) && !activeAppView
      ? onToggleRightPanel
      : null;
  const rightPanelChanges = useProjectDiffStats(
    gitCwd || sidebarCwd,
    showRightPanelToggle && isLocalProject(sidebarCwd),
  );
  // A new session takes over from a Mono in view.
  const onNewFromTitleBar = () => {
    if (monoViewIdRef.current) closeMonoView();
    onNew();
  };
  const monoTabStack = {
    viewId: monoViewId,
    name: monoViewMono ? monoLook(monoViewMono).name : undefined,
    overviewOpen: monoOverviewOpen,
    onToggleOverview: onToggleMonoOverview,
    onOpenSettings: onOpenMonoViewSettings,
    isSession: isMonoSession,
    shownSessionActive: monoShownSessionActive,
    activityTurnId: monoActivityShownTurnId,
    launchedSessions: monoLaunchedSessions,
    shownSessionId: shownMonoSessionId,
    onShowActivity: onShowMonoActivity,
    onOpenArtifact: onOpenMonoArtifact,
    onOpenDiff: onOpenMonoDiff,
    onCommitChanges: onCommitMonoChanges,
    onOpenSession: onOpenMonoSession,
    inset: insetLayout,
  };

  return {
    ...state,
    monoSettingsDialog,
    busyProjectPaths,
    sidebarMonos,
    chromeSurfaceOpen,
    compactProjectRail,
    titleBarSpansWindow,
    titleBarInBody,
    insetRightPanelShown,
    showRightPanelToggle,
    rightPanelChanges,
    onNewFromTitleBar,
    monoTabStack,
  };
}


export type WorkspaceMonoChromeState = ReturnType<typeof useWorkspaceMonoChrome>;
