import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { isBlankSession } from "../../features/projects/model/projectReturn";
import { isLocalProject } from "../../features/projects/model/recents";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import type { Session } from "../../features/sessions/model/session";
import {
  newTerminalFile,
  newTerminalWorkspaceTab,
  nextTerminalTitle,
  openTerminalTab,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";

type Options = {
  projectCwd: string;
  projectCwdRef: RefObject<string>;
  terminalCwd: string;
  sidebarCwd: string;
  activeTab: WorkspaceTab | undefined;
  sessionsRef: RefObject<Session[]>;
  lastPersisted: RefObject<Map<string, string>>;
  appendTab: (tab: WorkspaceTab, cwd?: string) => void;
  setActiveTabId: (id: string) => void;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  openProjectTerminal: (cwd: string) => boolean;
  forgetHarnessSession: (
    harness: Session["harness"],
    sessionId: string,
  ) => unknown;
};

/**
 * Opens a terminal in the project dock, as its own tab, or beside the active
 * session. A blank session in the target pane is retired first.
 */
export function useWorkspaceTerminalOpen({
  projectCwd,
  projectCwdRef,
  terminalCwd,
  sidebarCwd,
  activeTab,
  sessionsRef,
  lastPersisted,
  appendTab,
  setActiveTabId,
  setComposerFocused,
  setSessions,
  setTabs,
  openProjectTerminal,
  forgetHarnessSession,
}: Options) {
  const onOpenTerminal = useCallback(
    (cwd: string, asWorkspaceTab = false, occupySessionId?: string) => {
      const workdir = cwd || terminalCwd;
      if (!isLocalProject(projectCwdRef.current) || !isLocalProject(workdir))
        return;
      // The dock is only the default target. A requested workspace tab or a
      // terminal beside a specific session must not be swallowed by it: the
      // dock port answers true for every local project.
      const wantsDock = !asWorkspaceTab && occupySessionId === undefined;
      if (wantsDock && openProjectTerminal(workdir)) return;

      if (asWorkspaceTab || !activeTab) {
        const file = newTerminalFile(workdir, undefined, sidebarCwd);
        const tab = newTerminalWorkspaceTab(file);
        appendTab(tab, sidebarCwd);
        setActiveTabId(tab.id);
        setComposerFocused(false);
        return;
      }

      const occupying = sessionsRef.current.find(
        (session) => session.id === (occupySessionId ?? activeTab.focusedId),
      );
      const occupyPaneId =
        occupying && isBlankSession(occupying) ? occupying.id : undefined;
      if (occupyPaneId && occupying) {
        lastPersisted.current.delete(occupyPaneId);
        void forgetHarnessSession(occupying.harness, occupyPaneId);
        setSessions((prev) =>
          prev.filter((session) => session.id !== occupyPaneId),
        );
      }

      const file = newTerminalFile(
        workdir,
        nextTerminalTitle(activeTab, workdir),
        sidebarCwd,
      );
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTab.id
            ? openTerminalTab(tab, file, occupyPaneId)
            : tab,
        ),
      );
      setComposerFocused(false);
    },
    [
      activeTab,
      appendTab,
      forgetHarnessSession,
      lastPersisted,
      openProjectTerminal,
      projectCwdRef,
      sessionsRef,
      setActiveTabId,
      setComposerFocused,
      setSessions,
      setTabs,
      sidebarCwd,
      terminalCwd,
    ],
  );

  const onNewTerminal = useCallback(() => {
    onOpenTerminal(terminalCwd);
  }, [onOpenTerminal, terminalCwd]);

  const onNewTerminalInSession = useCallback(
    (sessionId: string) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (session?.worktreeRemoved) return;
      onOpenTerminal(
        session ? sessionWorkCwd(session) : projectCwd,
        false,
        sessionId,
      );
    },
    [onOpenTerminal, projectCwd, sessionsRef],
  );

  const onNewTerminalTab = useCallback(() => {
    onOpenTerminal(terminalCwd, true);
  }, [onOpenTerminal, terminalCwd]);

  return {
    onOpenTerminal,
    onNewTerminal,
    onNewTerminalInSession,
    onNewTerminalTab,
  };
}
