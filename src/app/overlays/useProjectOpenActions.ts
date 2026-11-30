import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { Session } from "../../features/sessions/model/session";
import {
  rememberProject,
  type RecentProject,
} from "../../features/projects/model/recents";
import {
  planProjectOpenRun,
  type ProjectOpenStep,
} from "../../features/projects/model/projectOpenRun";
import type { WorktreeFocus } from "../../features/source-control/model/worktreeFocus";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { pickFolders } from "../../platform/tauri/fs";
import type { ProjectReturnMemory } from "../../features/projects/model/projectReturn";

type WorkspaceNavigation = {
  cancel: () => void;
  selectProject: (path: string) => void;
  selectWorkspace: (path: string, focus?: WorktreeFocus) => void;
};

type Options = {
  sessionsRef: RefObject<Session[]>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  sidebarCwdRef: RefObject<string>;
  workspaceNavigation: WorkspaceNavigation;
  readProjectReturnMemory: () => ProjectReturnMemory;
  closeMonoView: () => void;
  onCwdChange: (sessionId: string, cwd: string) => void;
  insertBeside: (
    tabs: WorkspaceTab[],
    tab: WorkspaceTab,
    besideId: string | undefined,
    cwd: string,
  ) => WorkspaceTab[];
  activateTab: (tabId: string, paneId?: string) => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  setActiveTabId: (id: string) => void;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  setProjectCwd: Dispatch<SetStateAction<string>>;
  setRecents: Dispatch<SetStateAction<RecentProject[]>>;
};

/** Project picker and workspace opening, including multi-folder runs. */
export function useProjectOpenActions({
  sessionsRef,
  tabsRef,
  activeTabIdRef,
  sidebarCwdRef,
  workspaceNavigation,
  readProjectReturnMemory,
  closeMonoView,
  onCwdChange,
  insertBeside,
  activateTab,
  setSessions,
  setTabs,
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  setActiveTabId,
  setComposerFocused,
  setProjectCwd,
  setRecents,
}: Options) {
  const { cancel, selectProject, selectWorkspace } = workspaceNavigation;
  const openProjects = useCallback(
    (paths: readonly string[]) => {
      const steps = planProjectOpenRun({
        memory: readProjectReturnMemory(),
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        activeTabId: activeTabIdRef.current,
        paths,
      });
      const last = steps[steps.length - 1];
      if (!last) return;

      // After the early return, not before it. `pickFolders` hands back an
      // empty list when the picker is dismissed, and every path failing
      // `looksLikeProject` comes out the same way — so closing these first
      // meant cancelling a folder picker shut whatever the user had open.
      // Nothing below opens a project without also leaving one of these views.
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);

      // At most one folder can take the blank session, and it keeps the
      // retargeting rules `onCwdChange` already owns.
      const blank = steps.find(
        (step): step is Extract<ProjectOpenStep, { action: "reuse-blank" }> =>
          step.action === "reuse-blank",
      );
      if (blank) onCwdChange(blank.sessionId, blank.path);

      const created = steps.filter(
        (step): step is Extract<ProjectOpenStep, { action: "create" }> =>
          step.action === "create",
      );
      if (created.length > 0) {
        setSessions((prev) => [
          ...prev,
          ...created.map((step) => step.session),
        ]);
        // Each tab sits beside the one before it in the run, so the folders keep
        // their selection order.
        setTabs((prev) =>
          created.reduce(
            (tabs, step) =>
              insertBeside(tabs, step.tab, step.besideTabId, step.path),
            prev,
          ),
        );
      }

      // The folder chosen last ends up focused.
      switch (last.action) {
        case "create":
          setProjectCwd(last.path);
          setActiveTabId(last.tab.id);
          setComposerFocused(true);
          break;
        case "activate":
          setProjectCwd(last.path);
          activateTab(last.tabId, last.paneId);
          break;
        case "keep":
          setProjectCwd(last.path);
          break;
        case "reuse-blank":
          // `onCwdChange` already moved to it.
          break;
      }
      // Every project opened is remembered, the one chosen last most recently.
      for (const step of steps) setRecents(rememberProject(step.path));
    },
    [
      activateTab,
      activeTabIdRef,
      insertBeside,
      onCwdChange,
      readProjectReturnMemory,
      sessionsRef,
      setActiveTabId,
      setComposerFocused,
      setProjectCwd,
      setRecents,
      setSessions,
      setAutomationsViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setSearchViewOpen,
      setTabs,
      tabsRef,
    ],
  );

  const onSelectProject = useCallback(
    (path: string) => {
      closeMonoView();
      cancel();
      openProjects([path]);
      selectProject(path);
    },
    [closeMonoView, openProjects, cancel, selectProject],
  );

  const pickProject = useCallback(async () => {
    // Several folders can be taken at once; each opens as its own project, and
    // the last one selected ends up focused.
    openProjects(await pickFolders());
  }, [openProjects]);

  const onSelectWorkspace = useCallback(
    (focus?: WorktreeFocus) => {
      closeMonoView();
      setProjectCwd(sidebarCwdRef.current);
      selectWorkspace(sidebarCwdRef.current, focus);
    },
    [closeMonoView, setProjectCwd, sidebarCwdRef, selectWorkspace],
  );

  return { onSelectProject, pickProject, onSelectWorkspace };
}
