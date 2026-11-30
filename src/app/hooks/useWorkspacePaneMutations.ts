import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import {
  newDefaultSession,
  type RuntimeMode,
  type Session,
} from "../../features/sessions/model/session";
import {
  neighborLeafId,
  setSplitRatio,
  splitPane,
  type FocusDir,
  type PaneEdge,
  type SplitDir,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import {
  applyDetachPaneToTab,
} from "../../features/workspace/model/workspaceTabGroups";
import {
  movePaneInTabs,
  reorderPaneFiles,
  reorderWorkspaceTabs,
} from "../../features/workspace/model/workspaceTabMutations";

type Options = {
  activeTab: WorkspaceTab | undefined;
  tabsRef: RefObject<WorkspaceTab[]>;
  projectCwd: string;
  sessionDefaults:
    | { cwd?: string; runtimeMode?: RuntimeMode }
    | undefined;
  projectOfTab: (id: string) => string | undefined;
  closeMonoView: () => void;
  activateTab: (id: string, focusedId?: string) => void;
  onFocusPane: (paneId: string) => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  setProjectTerminalFocused: Dispatch<SetStateAction<boolean>>;
};

/** Split, reorder, move, detach and ratio changes for the workspace panes. */
export function useWorkspacePaneMutations({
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
}: Options) {
  const onSplit = useCallback(
    (dir: SplitDir) => {
      closeMonoView();
      if (!activeTab) return;
      const session = newDefaultSession(
        sessionDefaults?.cwd ?? projectCwd,
        sessionDefaults?.runtimeMode,
      );
      setSessions((prev) => [...prev, session]);
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== activeTab.id) return tab;
          return {
            ...tab,
            layout: splitPane(tab.layout, tab.focusedId, dir, session.id),
            focusedId: session.id,
          };
        }),
      );
      setComposerFocused(true);
    },
    [
      activeTab,
      closeMonoView,
      projectCwd,
      sessionDefaults?.cwd,
      sessionDefaults?.runtimeMode,
      setComposerFocused,
      setSessions,
      setTabs,
    ],
  );

  const onReorderTabs = useCallback(
    (ids: string[], movedId?: string) => {
      setTabs((prev) => reorderWorkspaceTabs(prev, ids, movedId, projectOfTab));
    },
    [projectOfTab, setTabs],
  );

  const onReorderFiles = useCallback(
    (paneId: string, ids: string[]) => {
      setTabs((prev) => reorderPaneFiles(prev, paneId, ids));
    },
    [setTabs],
  );

  const onMovePane = useCallback(
    (fromId: string, toId: string, edge: PaneEdge) => {
      setTabs((prev) => movePaneInTabs(prev, fromId, toId, edge));
    },
    [setTabs],
  );

  const onDetachPane = useCallback(
    (paneId: string, targetTabId: string, position: "before" | "after") => {
      const result = applyDetachPaneToTab({
        tabs: tabsRef.current,
        paneId,
        targetTabId,
        position,
      });
      if (!result) return;

      tabsRef.current = result.tabs;
      setTabs(result.tabs);
      setProjectTerminalFocused(false);
      activateTab(result.activeTabId, result.focusedId);
    },
    [
      activateTab,
      setProjectTerminalFocused,
      setTabs,
      tabsRef,
    ],
  );

  const onFocusDir = useCallback(
    (dir: FocusDir) => {
      if (!activeTab) return;
      const next = neighborLeafId(activeTab.layout, activeTab.focusedId, dir);
      if (!next) return;
      // A visible composer keeps focus when another pane becomes active, so
      // release it here or the destination composer never takes focus.
      if (document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      onFocusPane(next);
    },
    [activeTab, onFocusPane],
  );

  const onRatio = useCallback(
    (tabId: string, splitId: string, index: number, ratio: number) => {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === tabId
            ? {
                ...tab,
                layout: setSplitRatio(tab.layout, splitId, index, ratio),
              }
            : tab,
        ),
      );
    },
    [setTabs],
  );

  return {
    onSplit,
    onReorderTabs,
    onReorderFiles,
    onMovePane,
    onDetachPane,
    onFocusDir,
    onRatio,
  };
}
