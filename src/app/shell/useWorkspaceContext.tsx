import type { WorkspaceHarnessState } from "./useWorkspaceHarness";

import { useLinkedWorkItemPanels } from "../overlays/LinkedWorkItemPanels";
import { useCallback } from "react";
import { useEffect } from "react";
import { useMemo } from "react";
import { useRef } from "react";
import { useState } from "react";
import { setsEqual } from "../../shared/lib/sets";
import { monoTabId } from "../../features/workspace/model/appViewTabs";
import { useProjectBranches } from "../../features/source-control/hooks/useProjectBranches";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import { loadProjectSidebarTab } from "../../features/settings/model/projectSidebarTab";
import { saveProjectSidebarTab } from "../../features/settings/model/projectSidebarTab";
import { focusedFileTab } from "../../features/workspace/model/layout";
import { leafIds } from "../../features/workspace/model/layout";
import { newTerminalCwd } from "../../features/terminal/model/terminalTab";
import { isLiveHarness } from "../../integrations/harness";
import { refreshHarnessCatalogs } from "../../integrations/harness";
import { pathKey } from "../../shared/lib/paths";
import { isRemoteProjectPath } from "../../features/projects/model/recents";
import { looksLikeProject } from "../../features/projects/model/recents";
import { normalizeProjectPath } from "../../features/projects/model/recents";
import { sameProjectPath } from "../../features/projects/model/recents";
import { filterTabsForProject } from "../../features/workspace/model/workspaceTabGroups";
import { applyAddToChatRequest } from "../../features/sessions/model/addChatToWorkspace";
import { ADD_TO_CHAT_EVENT } from "../../features/sessions/model/quoteDraft";
import type { AddToChatRequest } from "../../features/sessions/model/quoteDraft";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import { monoForSession } from "../../features/monos/model/mono";
import { warmNativeSkills } from "../../features/skills/model/skills";
import { nativeSkillContextForSession } from "../../features/sessions/model/sessionSkills";
import { remoteTabCwd } from "./workspaceModelBridge";
import { remotePath } from "../../features/connections/model/remoteProjects";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";
import { remoteSessionGitCwd } from "../../features/connections/model/remoteProjects";

export function useWorkspaceContext(state: WorkspaceHarnessState) {
  const {
    activeTabId,
    activeTabIdRef,
    historyErrorCwd,
    insetLayout,
    insetLayoutRef,
    loadedProjects,
    monoViewId,
    monosSnap,
    projectCwd,
    projectCwdRef,
    sessions,
    sessionsRef,
    setActiveTabId,
    setComposerFocused,
    setProjectTerminalFocused,
    setSessions,
    setTabs,
    showRightPanel,
    tabs,
    tabsRef,
  } = state;

  const activeTab =
    tabs.find((t) => t.id === activeTabId) ??
    filterTabsForProject(tabs, sessions, projectCwd)[0] ??
    tabs[0];
  const active =
    sessions.find((session) => session.id === activeTab?.focusedId) ??
    sessions.find(
      (session) => activeTab && leafIds(activeTab.layout).includes(session.id),
    );
  const monoViewSession = monoViewId
    ? sessions.find((session) => session.id === monoViewId)
    : undefined;
  const monoCovers = !!monoViewId;
  // The open Mono's title tab, in the inset layout.
  const monoViewTabId = useMemo(() => {
    const monoId = monoViewId ? monoForSession(monoViewId)?.id : undefined;
    return monoId ? monoTabId(monoId) : undefined;
    // The roster is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monoViewId, monosSnap]);
  const {
    panels: linkedWorkItemPanels,
    activePanel: activeLinkedWorkItemPanel,
    requestRef: linkedWorkItemPanelRequest,
    addPanel: addLinkedWorkItemPanel,
    closePanel: closeLinkedWorkItemPanel,
    dismissPanel: dismissLinkedWorkItemPanel,
  } = useLinkedWorkItemPanels({ tabs, activeTab });

  const sessionDefaults = active ?? sessions[0];

  useEffect(() => {
    const openSessionForAddToChat = (event: Event) => {
      const detail = (event as CustomEvent<AddToChatRequest>).detail;
      if (!detail?.text) return;

      const result = applyAddToChatRequest({
        sessions: sessionsRef.current,
        tabs: tabsRef.current,
        activeTabId: activeTabIdRef.current,
        projectCwd: projectCwdRef.current,
        fallbackCwd: sessionDefaults?.cwd,
        defaultRuntimeMode: sessionDefaults?.runtimeMode,
        text: detail.text,
        mode: detail.mode,
      });
      if (!result) return;

      sessionsRef.current = result.sessions;
      tabsRef.current = result.tabs;
      setSessions(result.sessions);
      setTabs(result.tabs);
      setActiveTabId(result.activeTabId);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
    };

    window.addEventListener(ADD_TO_CHAT_EVENT, openSessionForAddToChat);
    return () =>
      window.removeEventListener(ADD_TO_CHAT_EVENT, openSessionForAddToChat);
  }, [sessionDefaults?.cwd, sessionDefaults?.runtimeMode]);

  const activeSkillContext = active
    ? nativeSkillContextForSession(active)
    : null;
  const activeSkillCwd = activeSkillContext?.cwd;

  useEffect(() => {
    if (!activeSkillContext || !activeSkillCwd) return;
    warmNativeSkills(activeSkillContext);
  }, [activeSkillCwd, active?.id, active?.harness]);

  const activeFile = activeTab ? focusedFileTab(activeTab) : undefined;
  // A Mono belongs to no project, so its view keeps the project in place.
  const sidebarCwd =
    activeFile?.projectCwd ?? activeFile?.cwd ?? active?.cwd ?? projectCwd;
  const sidebarCwdRef = useRef(sidebarCwd);
  sidebarCwdRef.current = sidebarCwd;
  // Each inset space is one project, so its Inbox, Notes and Automations (and
  // the Inbox dot) show that project's items; the classic layout shows all.
  const appViewScope =
    insetLayout && looksLikeProject(sidebarCwd) ? sidebarCwd : undefined;
  const [sidebarTabSelection, setSidebarTabSelection] = useState<{
    project: string;
    tab: SidebarTabId;
  }>(() => ({
    project: pathKey(sidebarCwd),
    tab: loadProjectSidebarTab(sidebarCwd),
  }));
  const sidebarTab =
    sidebarTabSelection.project === pathKey(sidebarCwd)
      ? sidebarTabSelection.tab
      : loadProjectSidebarTab(sidebarCwd);
  const setSidebarTab = useCallback(
    (tab: SidebarTabId, project?: string) => {
      // Inset: Explorer and Changes open in the right panel; the sidebar stays
      // on the sessions.
      if (insetLayoutRef.current && (tab === "files" || tab === "changes")) {
        showRightPanel(tab);
        return;
      }
      const cwd = project ?? sidebarCwdRef.current;
      saveProjectSidebarTab(cwd, tab);
      setSidebarTabSelection({
        project: pathKey(cwd),
        tab: tab === "inbox" ? "sessions" : tab,
      });
    },
    [showRightPanel],
  );
  const sidebarCwdKey =
    sidebarCwd && sidebarCwd !== "~" ? normalizeProjectPath(sidebarCwd) : null;
  const historyFailed =
    sidebarCwdKey != null && historyErrorCwd === sidebarCwdKey;
  // True from the very first frame that shows a project we have never listed,
  // so the sidebar can stay blank instead of flashing "No sessions yet".
  const historyPending =
    sidebarCwdKey != null &&
    !loadedProjects.has(sidebarCwdKey) &&
    !historyFailed;
  const gitCwd =
    activeFile?.cwd ?? (active ? sessionWorkCwd(active) : sidebarCwd);
  const terminalCwd = newTerminalCwd({
    activeFile,
    session: active,
    fallback: sidebarCwd,
  });
  const gitCwdBranches = useProjectBranches(
    gitCwd,
    Boolean(gitCwd) && gitCwd !== "~" && !isRemoteProjectPath(sidebarCwd),
  );
  const explorerRootLabel =
    active?.worktreeCwd && sameProjectPath(gitCwd, sessionWorkCwd(active))
      ? active.branch || gitCwdBranches?.current || undefined
      : undefined;
  const remoteFilesProject = remoteProjectFor(sidebarCwd);
  // The host checkout the remote tab is aimed at — the attached session's
  // work path or a worktree picked before the first message.
  const remoteTabCheckout = remoteFilesProject
    ? remoteTabCwd(sidebarCwd, active?.id)
    : undefined;
  const filesCwd = remoteFilesProject
    ? isRemoteProjectPath(gitCwd)
      ? gitCwd
      : remotePath(
          remoteFilesProject.environmentId,
          remoteTabCheckout ??
            (gitCwd && gitCwd !== sidebarCwd ? gitCwd : remoteFilesProject.cwd),
        )
    : gitCwd;
  // Git follows the session's own work path (a linked worktree included),
  // never the terminal-following files cwd: a remote session working in a
  // separate worktree diffed the main checkout and showed "No file changes".
  const gitRootCwd = remoteFilesProject
    ? remoteSessionGitCwd(
        remoteFilesProject,
        gitCwd,
        sidebarCwd,
        remoteTabCheckout,
      )
    : gitCwd;
  const gitCwdRef = useRef(gitRootCwd);
  gitCwdRef.current = gitRootCwd;
  const projectBranches = useProjectBranches(
    sidebarCwd,
    Boolean(sidebarCwd) && sidebarCwd !== "~",
  );

  const nextBusySessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of sessions) {
      if (session.busy) {
        ids.add(session.id);
        if (session.orchestrationLeadId) ids.add(session.orchestrationLeadId);
      }
    }
    return ids;
  }, [sessions]);
  const busySessionIdsRef = useRef(nextBusySessionIds);
  if (!setsEqual(busySessionIdsRef.current, nextBusySessionIds)) {
    busySessionIdsRef.current = nextBusySessionIds;
  }
  const busySessionIds = busySessionIdsRef.current;

  // The popover blur re-composites on every repaint behind it. While a turn
  // streams, the transcript under an open menu repaints constantly and
  // WebKitGTK stutters, so the glass drops to a smaller radius for exactly
  // that window (html.has-chat-background.is-turn-active in index.css).
  // Idle menus keep the full radius; the glass never goes solid.
  useEffect(() => {
    document.documentElement.classList.toggle(
      "is-turn-active",
      busySessionIds.size > 0,
    );
    return () => document.documentElement.classList.remove("is-turn-active");
  }, [busySessionIds]);

  /** Probe the active session's harness for its live model catalog whenever
   * the active harness changes. Catalogs load lazily (probing spawns a CLI
   * process) and the boot refresh runs before restored sessions land, so a
   * fresh session would otherwise show only the built-in fallback model
   * until the picker happened to be opened. Idempotent: refreshHarnessCatalogs
   * dedupes via hasLiveCatalog and its inflight map. */
  const activeHarness = active?.harness;
  useEffect(() => {
    if (!activeHarness || !isLiveHarness(activeHarness)) return;
    void refreshHarnessCatalogs([activeHarness]);
  }, [activeHarness]);

  return {
    ...state,
    activeTab,
    active,
    monoViewSession,
    monoCovers,
    monoViewTabId,
    linkedWorkItemPanels,
    activeLinkedWorkItemPanel,
    linkedWorkItemPanelRequest,
    addLinkedWorkItemPanel,
    closeLinkedWorkItemPanel,
    dismissLinkedWorkItemPanel,
    sessionDefaults,
    sidebarCwd,
    sidebarCwdRef,
    appViewScope,
    setSidebarTabSelection,
    sidebarTab,
    setSidebarTab,
    historyFailed,
    historyPending,
    gitCwd,
    terminalCwd,
    explorerRootLabel,
    filesCwd,
    gitCwdRef,
    projectBranches,
    busySessionIds,
  };
}


export type WorkspaceContextState = ReturnType<typeof useWorkspaceContext>;
