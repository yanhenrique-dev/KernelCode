import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { Session } from "../../features/sessions/model/session";
import { newDefaultSession } from "../../features/sessions/model/session";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import { clearComposerDraft } from "../../features/sessions/model/draftCache";
import { rememberLoadedSession } from "../../features/sessions/data/sessionCache";
import { shouldPersistSession } from "../../features/sessions/data/sessionStore";
import {
  archiveProject,
  forgetProject,
  looksLikeProject,
  normalizeProjectPath,
  rememberProject,
  sameProjectPath,
  type RecentProject,
} from "../../features/projects/model/recents";
import { forgetProjectLocation } from "../../features/projects/data/projectLocation";
import { removeProjectData } from "../../features/projects/model/projectData";
import { newTab } from "../../features/workspace/model/layout";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { removeSessionsFromTabs } from "../../features/workspace/model/workspaceTabGroups";
import type { ProjectTerminalDock } from "../../features/projects/model/projectTerminal";
import { loadProjectSidebarTab } from "../../features/settings/model/projectSidebarTab";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import {
  cancelHarnessTurn,
  forgetHarnessSession,
} from "../../integrations/harness";

type SidebarTabSelection = {
  project: string;
  tab: SidebarTabId;
};

type Options = {
  activeTabId: string;
  sessionsRef: RefObject<Session[]>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  projectCwdRef: RefObject<string>;
  loadedSessionCache: RefObject<Map<string, Session>>;
  sessionLoads: RefObject<Map<string, Promise<Session | null>>>;
  pendingPersist: RefObject<Map<string, Session>>;
  lastPersisted: RefObject<Map<string, string>>;
  turnGen: RefObject<Map<string, number>>;
  persistSession: (session: Session) => void;
  invalidateLoadedSession: (sessionId: string) => void;
  onSelectProject: (path: string) => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setActiveTabId: (id: string) => void;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  setProjectCwd: Dispatch<SetStateAction<string>>;
  setRecents: Dispatch<SetStateAction<RecentProject[]>>;
  setSidebarTabSelection: Dispatch<SetStateAction<SidebarTabSelection>>;
  setDirtyFiles: Dispatch<SetStateAction<Set<string>>>;
  setProjectTerminals: Dispatch<SetStateAction<ProjectTerminalDock[]>>;
  setFailedProjectRemoval: Dispatch<SetStateAction<string[] | null>>;
};

/** Project removal and restore from the project menu and archive. */
export function useProjectRemoval({
  activeTabId,
  sessionsRef,
  tabsRef,
  activeTabIdRef,
  projectCwdRef,
  loadedSessionCache,
  sessionLoads,
  pendingPersist,
  lastPersisted,
  turnGen,
  persistSession,
  invalidateLoadedSession,
  onSelectProject,
  setSessions,
  setTabs,
  setActiveTabId,
  setComposerFocused,
  setProjectCwd,
  setRecents,
  setSidebarTabSelection,
  setDirtyFiles,
  setProjectTerminals,
  setFailedProjectRemoval,
}: Options) {
  const onRemoveProject = useCallback(
    (path: string, options: { purgeData: boolean }) => {
      const normalized = normalizeProjectPath(path);
      const wasCurrent = sameProjectPath(projectCwdRef.current, normalized);
      const remaining = options.purgeData
        ? forgetProject(normalized)
        : archiveProject(normalized);
      if (options.purgeData) {
        forgetProjectLocation(normalized);
        setSidebarTabSelection((current) =>
          sameProjectPath(current.project, normalized)
            ? { project: "~", tab: loadProjectSidebarTab("~") }
            : current,
        );
      }
      setRecents(remaining);

      const tabs = tabsRef.current;
      const sessions = sessionsRef.current;
      const projectSessions = sessions.filter((session) =>
        sameProjectPath(session.cwd, normalized),
      );
      const projectSessionIds = new Set(
        projectSessions.map((session) => session.id),
      );

      if (options.purgeData) {
        const cachedOrLoading = new Set([
          ...loadedSessionCache.current.keys(),
          ...sessionLoads.current.keys(),
        ]);
        for (const sessionId of cachedOrLoading) {
          invalidateLoadedSession(sessionId);
        }
        for (const session of projectSessions) {
          pendingPersist.current.delete(session.id);
          clearComposerDraft(session.id);
          if (session.busy) {
            turnGen.current.set(
              session.id,
              (turnGen.current.get(session.id) ?? 0) + 1,
            );
            for (const id of sessionChildHarnesses(session)) {
              void cancelHarnessTurn(id, session.id);
            }
          }
          for (const id of sessionChildHarnesses(session)) {
            void forgetHarnessSession(id, session.id);
          }
          lastPersisted.current.delete(session.id);
        }
        void removeProjectData(normalized).then((failures) => {
          if (failures.length > 0) setFailedProjectRemoval(failures);
        });
      } else {
        for (const session of projectSessions) {
          if (session.busy) continue;
          if (shouldPersistSession(session)) {
            rememberLoadedSession(loadedSessionCache.current, session);
          }
          persistSession(session);
          pendingPersist.current.delete(session.id);
          for (const id of sessionChildHarnesses(session)) {
            void forgetHarnessSession(id, session.id);
          }
        }
      }

      // Close the removed project's panes, not every tab that happens to
      // contain one: a mixed-project split keeps its other panes alive.
      let nextTabs = removeSessionsFromTabs(tabs, projectSessionIds);
      let nextSessions = sessions.filter((session) => {
        if (!projectSessionIds.has(session.id)) return true;
        return !options.purgeData && session.busy;
      });
      let nextActiveTabId = activeTabIdRef.current;

      if (nextTabs.length === 0) {
        const fallback = nextSessions[0];
        const session = newDefaultSession("~", fallback?.runtimeMode);
        const tab = newTab(session.id);
        nextSessions = [...nextSessions, session];
        nextTabs = [tab];
        nextActiveTabId = tab.id;
      } else if (!nextTabs.some((tab) => tab.id === nextActiveTabId)) {
        nextActiveTabId = nextTabs[0]?.id ?? nextActiveTabId;
      }

      sessionsRef.current = nextSessions;
      tabsRef.current = nextTabs;
      activeTabIdRef.current = nextActiveTabId;
      setSessions(nextSessions);
      setTabs(nextTabs);
      if (nextActiveTabId !== activeTabId) {
        setActiveTabId(nextActiveTabId);
      }
      const nextTabIds = new Set(nextTabs.map((tab) => tab.id));
      setDirtyFiles((prev) => {
        const updated = new Set(prev);
        for (const tab of tabs) {
          if (nextTabIds.has(tab.id)) continue;
          for (const file of [
            ...tab.editorPanes.flatMap((pane) => pane.files),
            ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
          ]) {
            updated.delete(file.id);
          }
        }
        return updated;
      });
      setProjectTerminals((prev) =>
        prev.filter((dock) => !sameProjectPath(dock.projectPath, normalized)),
      );

      if (wasCurrent) {
        const next = remaining.find((item) => looksLikeProject(item.path));
        if (next) {
          onSelectProject(next.path);
          setProjectCwd(next.path);
        } else {
          setProjectCwd("~");
          setComposerFocused(true);
        }
      }
    },
    [
      activeTabId,
      activeTabIdRef,
      invalidateLoadedSession,
      lastPersisted,
      loadedSessionCache,
      onSelectProject,
      pendingPersist,
      persistSession,
      projectCwdRef,
      sessionLoads,
      sessionsRef,
      setActiveTabId,
      setComposerFocused,
      setDirtyFiles,
      setFailedProjectRemoval,
      setProjectCwd,
      setProjectTerminals,
      setRecents,
      setSessions,
      setSidebarTabSelection,
      setTabs,
      tabsRef,
      turnGen,
    ],
  );

  const onRestoreProject = useCallback(
    (path: string) => {
      setRecents(rememberProject(path));
      onSelectProject(path);
    },
    [onSelectProject, setRecents],
  );

  return { onRemoveProject, onRestoreProject };
}
