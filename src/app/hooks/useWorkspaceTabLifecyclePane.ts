import { useCallback } from "react";

import {
  closeLeaf,
  findSurfacePane,
  leafIds,
} from "../../features/workspace/model/layout";
import { planWorkspaceTabClose } from "../../features/workspace/model/workspaceTabGroups";
import type { WorkspaceTabLifecycleOptions } from "./useWorkspaceTabLifecycleOptions";

type ClearTabSession = (
  id: string,
  opts?: { confirmed?: boolean; selectNeighbor?: boolean },
) => void;

/** Closing one pane, or a title-bar workspace tab. */
export function useWorkspaceTabLifecyclePane(
  options: WorkspaceTabLifecycleOptions,
  onClearTabSession: ClearTabSession,
) {
  const {
    activeTab,
    tabsRef,
    sessionsRef,
    activeTabIdRef,
    monoViewIdRef,
    insetLayoutRef,
    tabCloseScope,
    tabWorktreeOf,
    closeMonoView,
    onCloseTab,
    onCloseFile,
    persistSession,
    refreshHistory,
    setTabs,
    setComposerFocused,
    sidebarCwd,
  } = options;

  const onClosePane = useCallback(
    (sessionId?: string) => {
      if (monoViewIdRef.current) {
        closeMonoView();
        setComposerFocused(true);
        return;
      }
      // The project terminal is shared by every workspace tab in the project,
      // so pane and title-bar close buttons stay scoped to workspace tabs and
      // panes. Ctrl+W goes through onCloseFocused to reach the dock.
      if (!activeTab) return;
      const focusedSurface = findSurfacePane(activeTab, activeTab.focusedId);
      if (sessionId === undefined && focusedSurface) {
        onCloseFile(focusedSurface.pane.id, focusedSurface.pane.activeFileId);
        return;
      }
      const closingId = sessionId ?? activeTab.focusedId;
      const ids = leafIds(activeTab.layout);
      const sessionIds = ids.filter((paneId) =>
        sessionsRef.current.some((session) => session.id === paneId),
      );
      if (!sessionIds.includes(closingId)) return;
      const nextTab = closeLeaf(activeTab, closingId);
      if (!nextTab) {
        const closePlan = planWorkspaceTabClose({
          tabs: tabsRef.current,
          sessions: sessionsRef.current,
          closingTabId: activeTab.id,
          scope: tabCloseScope,
          worktreeOf: tabWorktreeOf,
        });
        if (closePlan.action === "keep") {
          onClearTabSession(activeTab.id, { selectNeighbor: true });
        } else {
          onCloseTab(activeTab.id);
        }
        return;
      }
      persistSession(sessionsRef.current.find((s) => s.id === closingId));
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? { ...t, layout: nextTab.layout, focusedId: nextTab.focusedId }
            : t,
        ),
      );
      if (closingId === activeTab.focusedId) {
        setComposerFocused(
          nextTab &&
            sessionsRef.current.some(
              (session) => session.id === nextTab.focusedId,
            ),
        );
      }
      void refreshHistory(sidebarCwd);
    },
    [
      activeTab,
      closeMonoView,
      monoViewIdRef,
      onClearTabSession,
      onCloseFile,
      onCloseTab,
      persistSession,
      refreshHistory,
      sessionsRef,
      setComposerFocused,
      setTabs,
      sidebarCwd,
      tabCloseScope,
      tabWorktreeOf,
      tabsRef,
    ],
  );

  const onCloseTitleTab = useCallback(
    (id: string) => {
      // The inset layout shows a Mono as its own tab, which closing another
      // tab leaves alone.
      if (!insetLayoutRef.current) closeMonoView();
      const closePlan = planWorkspaceTabClose({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        closingTabId: id,
        scope: tabCloseScope,
        worktreeOf: tabWorktreeOf,
      });
      if (closePlan.action === "keep" && id === activeTabIdRef.current) {
        onClosePane();
        return;
      }
      onCloseTab(id);
    },
    [
      activeTabIdRef,
      closeMonoView,
      insetLayoutRef,
      onClosePane,
      onCloseTab,
      sessionsRef,
      tabCloseScope,
      tabWorktreeOf,
      tabsRef,
    ],
  );

  return { onClosePane, onCloseTitleTab };
}
