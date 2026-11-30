import type { WorkspaceTabSurfacesState } from "./useWorkspaceTabSurfaces";

import { useSessionFocusActions } from "../hooks/useSessionFocusActions";
import { useDiffOpenHandlers } from "../hooks/useDiffOpenHandlers";
import { useWorkspacePaneMutations } from "../hooks/useWorkspacePaneMutations";
import { useHistorySessionMutations } from "../hooks/useHistorySessionMutations";
import { useTabNavigation } from "../hooks/useTabNavigation";
import { useCallback } from "react";
import { leafIds } from "../../features/workspace/model/layout";

export function useWorkspacePaneActions(state: WorkspaceTabSurfacesState) {
  const {
    activateTab,
    activeTab,
    activeTabId,
    activeTabIdRef,
    closeMonoView,
    commitTabVisit,
    deckProjectTabs,
    dismissLinkedWorkItemPanel,
    gitCwdRef,
    history,
    inboxAskPortal,
    lastPersisted,
    loadedSessionCache,
    monoViewIdRef,
    openingSessionIds,
    projectCwd,
    projectOfTab,
    refreshSidebar,
    sessionDefaults,
    sessionLoadEpochs,
    sessionLoads,
    sessionsRef,
    setActiveTabId,
    setComposerFocused,
    setHistory,
    setMonoChangesRequest,
    setMonoOverviewDocument,
    setMonoOverviewOpen,
    setMonoOverviewTab,
    setMonoShownSession,
    setMonoShownSessionFocused,
    setProjectTerminalFocused,
    setSessions,
    setSidebarTab,
    setStoredLinkedSessions,
    setTabs,
    shownMonoSessionIdRef,
    sidebarCwdRef,
    tabVisitFromHistoryRef,
    tabVisitRef,
    tabsRef,
    workspaceNavigation,
  } = state;

  const { onNext, onPrev, onVisitBack, onVisitForward, onActivate } =
    useTabNavigation({
      view: { monoViewIdRef },
      tabs: { tabsRef, activeTabId, activeTabIdRef, deckProjectTabs },
      history: { tabVisitRef, tabVisitFromHistoryRef, commitTabVisit },
      activateTab,
    });

  const onFocusPane = useCallback(
    (paneId: string) => {
      if (paneId === monoViewIdRef.current) {
        setMonoShownSessionFocused(false);
        setProjectTerminalFocused(false);
        setComposerFocused(true);
        return;
      }
      if (paneId === shownMonoSessionIdRef.current) {
        setMonoShownSessionFocused(true);
        setProjectTerminalFocused(false);
        setComposerFocused(true);
        return;
      }
      // Over the Mono, only its sidebar holds panes outside the workspace: a
      // launched session sliding away as another opens. Its late focus must
      // not close the Mono and send that session to its project.
      if (
        monoViewIdRef.current &&
        !tabsRef.current.some((tab) => leafIds(tab.layout).includes(paneId))
      )
        return;
      closeMonoView();
      if (
        tabsRef.current.find((tab) => tab.id === activeTabIdRef.current)
          ?.focusedId !== paneId
      )
        workspaceNavigation.cancel();
      setProjectTerminalFocused(false);
      if (inboxAskPortal?.sessionId === paneId) {
        setComposerFocused(true);
        return;
      }
      setTabs((prev) => {
        const selectedId = activeTabIdRef.current;
        const selected = prev.find((tab) => tab.id === selectedId);
        if (
          !selected ||
          (selected.focusedId === paneId && !selected.diffFocused)
        )
          return prev;
        return prev.map((tab) =>
          tab.id === selectedId
            ? { ...tab, focusedId: paneId, diffFocused: false }
            : tab,
        );
      });
      setComposerFocused(
        sessionsRef.current.some((session) => session.id === paneId),
      );
    },
    [inboxAskPortal, closeMonoView],
  );

  const {
    onSplit,
    onReorderTabs,
    onReorderFiles,
    onMovePane,
    onDetachPane,
    onFocusDir,
    onRatio,
  } = useWorkspacePaneMutations({
    activeTab,
    tabsRef,
    projectCwd,
    sessionDefaults,
    projectOfTab,
    closeMonoView,
    activateTab,
    onFocusPane,
    setSessions,
    setTabs,
    setComposerFocused,
    setProjectTerminalFocused,
  });

  const {
    onOpenDiff,
    onOpenMonoDiff,
    onCommitMonoChanges,
    onOpenWorkingTreeDiff,
    onOpenAllChanges,
    onOpenCommit,
  } = useDiffOpenHandlers({
    activeTabId,
    gitCwdRef,
    sessionsRef,
    sidebarCwdRef,
    setTabs,
    setSidebarTab,
    setComposerFocused,
    setMonoShownSession,
    setMonoOverviewDocument,
    setMonoChangesRequest,
    setMonoOverviewTab,
    setMonoOverviewOpen,
  });

  const onShowSourceControl = useCallback(() => {
    setSidebarTab("changes");
  }, []);

  const onToggleChanges = useCallback(() => {
    onShowSourceControl();
  }, [onShowSourceControl]);

  const {
    focusOpenSession,
    replaceBlankPaneWithSession,
    invalidateLoadedSession,
  } = useSessionFocusActions({
    tabsRef,
    sessionsRef,
    activeTabIdRef,
    loadedSessionCache,
    lastPersisted,
    openingSessionIds,
    sessionLoads,
    sessionLoadEpochs,
    setActiveTabId,
    setTabs,
    setSessions,
    setComposerFocused,
  });

  const {
    onPinHistorySession,
    onPinHistorySessions,
    onSetHistorySessionLinkedWorkItem,
  } = useHistorySessionMutations({
    sessionsRef,
    setSessions,
    history,
    setHistory,
    setStoredLinkedSessions,
    invalidateLoadedSession,
    dismissLinkedWorkItemPanel,
    refreshSidebar,
  });

  return {
    ...state,
    onNext,
    onPrev,
    onVisitBack,
    onVisitForward,
    onActivate,
    onFocusPane,
    onSplit,
    onReorderTabs,
    onReorderFiles,
    onMovePane,
    onDetachPane,
    onFocusDir,
    onRatio,
    onOpenDiff,
    onOpenMonoDiff,
    onCommitMonoChanges,
    onOpenWorkingTreeDiff,
    onOpenAllChanges,
    onOpenCommit,
    onToggleChanges,
    focusOpenSession,
    replaceBlankPaneWithSession,
    invalidateLoadedSession,
    onPinHistorySession,
    onPinHistorySessions,
    onSetHistorySessionLinkedWorkItem,
  };
}


export type WorkspacePaneActionsState = ReturnType<typeof useWorkspacePaneActions>;
