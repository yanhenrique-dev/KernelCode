import type { WorkspacePersistenceState } from "./useWorkspacePersistence";
import type { WorkspaceLateBindings } from "./WorkspaceFoundation";

import { beginTabSwitch } from "../model/navigationPerformance";
import { useCallback } from "react";
import { useEffect } from "react";
import type { WorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import { leafIds } from "../../features/workspace/model/layout";
import { newTab } from "../../features/workspace/model/layout";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { insertTabBesideActive } from "../../features/workspace/model/tabGroups";
import { projectName } from "../../shared/lib/paths";
import { looksLikeProject } from "../../features/projects/model/recents";
import { normalizeProjectPath } from "../../features/projects/model/recents";
import { rememberProject } from "../../features/projects/model/recents";
import { sameProjectPath } from "../../features/projects/model/recents";
import { focusedWorkspaceTabCwd } from "../../features/workspace/model/workspaceTabGroups";
import { newWorkspaceSession } from "../model/newWorkspaceSession";
import { newDefaultSession } from "../../features/sessions/model/session";
import { canTabVisitBack } from "../../features/workspace/model/tabVisitHistory";
import { canTabVisitForward } from "../../features/workspace/model/tabVisitHistory";
import { pruneTabVisitHistory } from "../../features/workspace/model/tabVisitHistory";
import { recordTabVisit } from "../../features/workspace/model/tabVisitHistory";
import type { TabVisitHistory } from "../../features/workspace/model/tabVisitHistory";

export function useWorkspaceTabNavigation(
  state: WorkspacePersistenceState,
  late: { current: WorkspaceLateBindings },
) {
  const {
    activeTabId,
    activeTabIdRef,
    closeMonoView,
    projectCwdRef,
    projectOfTab,
    sessionDefaults,
    sessionsRef,
    setActiveTabId,
    setActiveTabIdState,
    setAutomationsViewOpen,
    setComposerFocused,
    setInboxViewOpen,
    setNotesViewOpen,
    setProjectCwd,
    setRecents,
    setSearchViewOpen,
    setSessions,
    setTabVisitNav,
    setTabs,
    sidebarCwd,
    tabVisitFromHistoryRef,
    tabVisitRef,
    tabs,
    tabsRef,
  } = state;

  const activateTab = useCallback(
    (
      id: string,
      paneId?: string,
      reason: "session" | "workspace" = "session",
    ) => {
      if (id !== activeTabIdRef.current) beginTabSwitch(id);
      closeMonoView();
      const tab = tabsRef.current.find((entry) => entry.id === id);
      const nextFocusedId =
        tab &&
        paneId &&
        (leafIds(tab.layout).includes(paneId) ||
          tab.editorPanes.some((entry) => entry.id === paneId) ||
          (tab.terminalPanes ?? []).some((entry) => entry.id === paneId))
          ? paneId
          : tab?.focusedId;

      if (reason === "workspace") setActiveTabIdState(id);
      else setActiveTabId(id);
      if (tab && nextFocusedId && nextFocusedId !== tab.focusedId) {
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? { ...entry, focusedId: nextFocusedId, diffFocused: false }
              : entry,
          ),
        );
      }

      if (tab) {
        const focusedTab = nextFocusedId
          ? { ...tab, focusedId: nextFocusedId }
          : tab;
        const cwd = focusedWorkspaceTabCwd(focusedTab, sessionsRef.current);
        if (cwd && looksLikeProject(cwd)) {
          const normalized = normalizeProjectPath(cwd);
          if (!sameProjectPath(normalized, projectCwdRef.current)) {
            setProjectCwd(normalized);
            setRecents(rememberProject(normalized));
          }
        }
      }
      setComposerFocused(
        !!nextFocusedId &&
          sessionsRef.current.some((session) => session.id === nextFocusedId),
      );
    },
    [],
  );

  const commitTabVisit = useCallback((history: TabVisitHistory) => {
    tabVisitRef.current = history;
    const canBack = canTabVisitBack(history);
    const canForward = canTabVisitForward(history);
    setTabVisitNav((prev) =>
      prev.canBack === canBack && prev.canForward === canForward
        ? prev
        : { canBack, canForward },
    );
  }, []);

  useEffect(() => {
    const openIds = new Set(tabs.map((tab) => tab.id));
    let next = pruneTabVisitHistory(tabVisitRef.current, openIds, activeTabId);
    if (tabVisitFromHistoryRef.current) {
      tabVisitFromHistoryRef.current = false;
    } else if (next.current !== activeTabId) {
      next = recordTabVisit(next, activeTabId);
    }
    commitTabVisit(pruneTabVisitHistory(next, openIds, activeTabId));
  }, [activeTabId, commitTabVisit, tabs]);

  /** `cwd` scopes group inheritance: a tab from another project starts alone. */
  const insertBeside = useCallback(
    (
      prev: WorkspaceTab[],
      tab: WorkspaceTab,
      anchorId: string | undefined,
      cwd?: string,
    ) =>
      insertTabBesideActive(prev, tab, anchorId, (id) =>
        id === tab.id ? (cwd ? projectName(cwd) : undefined) : projectOfTab(id),
      ),
    [projectOfTab],
  );

  const insertBesideActive = useCallback(
    (prev: WorkspaceTab[], tab: WorkspaceTab, cwd?: string) =>
      insertBeside(prev, tab, activeTabIdRef.current, cwd),
    [insertBeside],
  );

  const appendTab = useCallback(
    (tab: WorkspaceTab, cwd?: string) => {
      setTabs((prev) => insertBesideActive(prev, tab, cwd));
    },
    [insertBesideActive],
  );

  const createWorkspaceTab = useCallback(
    (cwd: string, focus?: WorktreeFocus) => {
      const session = {
        ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
        ...(focus && !sameProjectPath(focus.path, cwd)
          ? { worktreeCwd: focus.path, branch: focus.branch ?? undefined }
          : {}),
      };
      const tab = newTab(session.id);
      setSessions((prev) => [...prev, session]);
      appendTab(tab, cwd);
      return tab.id;
    },
    [appendTab, sessionDefaults?.runtimeMode],
  );

  const onNew = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setNotesViewOpen(false);
    setAutomationsViewOpen(false);
    const cwd = sidebarCwd;
    const session = newWorkspaceSession(cwd, sessionDefaults?.runtimeMode);
    const tab = newTab(session.id);
    setSessions((prev) => [...prev, session]);
    appendTab(tab, cwd);
    setActiveTabId(tab.id);
    setComposerFocused(true);
    return session.id;
  }, [appendTab, sessionDefaults?.runtimeMode, sidebarCwd]);

  late.current.activateTab = activateTab;
  late.current.createWorkspaceTab = createWorkspaceTab;

  return {
    ...state,
    activateTab,
    commitTabVisit,
    insertBeside,
    insertBesideActive,
    appendTab,
    onNew,
  };
}


export type WorkspaceTabNavigationState = ReturnType<typeof useWorkspaceTabNavigation>;
