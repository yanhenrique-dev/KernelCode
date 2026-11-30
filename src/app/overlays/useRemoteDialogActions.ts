import {
  useCallback,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { rememberRemoteSession } from "../../features/connections/model/connections";
import type { HostSession } from "../../features/connections/model/protocol";
import { remoteSessionState } from "../../features/connections/model/remoteSessionState";
import { findRemoteSessionTab } from "../../features/connections/model/remoteSessionTabs";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";
import {
  leafIds,
  newTab,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import {
  planWorkspaceTabClose,
  type WorkspaceTabCloseScope,
} from "../../features/workspace/model/workspaceTabGroups";
import {
  newDefaultSession,
  type Session,
} from "../../features/sessions/model/session";
import { remoteSessionFor } from "../../features/connections/model/connections";
import { useSessionOpenActionsState } from "../hooks/useSessionOpenActions";
import { trNow } from "../model/localeNow";

type Options = {
  tabsRef: RefObject<WorkspaceTab[]>;
  sessionsRef: RefObject<Session[]>;
  sessionDefaults?: Session;
  tabCloseScope: WorkspaceTabCloseScope;
  tabWorktreeOf: (tab: WorkspaceTab) => string | null;
  activateTab: (tabId: string, paneId?: string) => void;
  appendTab: (tab: WorkspaceTab, cwd?: string) => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setActiveTabId: (id: string) => void;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  onClearTabSession: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
};

/**
 * Remote-project dialog state and the tab/session bookkeeping a remote
 * selection or deletion performs before the overlay closes.
 */
export function useRemoteDialogActions({
  tabsRef,
  sessionsRef,
  sessionDefaults,
  tabCloseScope,
  tabWorktreeOf,
  activateTab,
  appendTab,
  setSessions,
  setActiveTabId,
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  onClearTabSession,
  onCloseTab,
}: Options) {
  const { remoteProjectDialogOpen, setRemoteProjectDialogOpen } =
    useSessionOpenActionsState();

  const onSelectRemoteSession = useCallback(
    (project: string, remoteSessionId: string) => {
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);
      const existing = findRemoteSessionTab(
        tabsRef.current,
        sessionsRef.current,
        project,
        remoteSessionId,
      );
      if (existing) {
        activateTab(existing.tab.id, existing.shellId);
        return;
      }
      // Reserve a dedicated tab immediately. An apparently blank remote tab
      // may hold composer text or a create/upload that the host has not accepted.
      const session = newDefaultSession(project, sessionDefaults?.runtimeMode);
      const tab = newTab(session.id);
      rememberRemoteSession(session.id, remoteSessionId);
      setSessions((prev) => [...prev, session]);
      appendTab(tab, project);
      setActiveTabId(tab.id);
    },
    [
      activateTab,
      appendTab,
      sessionDefaults?.runtimeMode,
      sessionsRef,
      setActiveTabId,
      setAutomationsViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setSearchViewOpen,
      setSessions,
      tabsRef,
    ],
  );

  const onRemoteSessionDeleted = useCallback(
    (remoteSessionId: string) => {
      const tab = tabsRef.current.find((entry) =>
        leafIds(entry.layout).some(
          (shellId) => remoteSessionFor(shellId) === remoteSessionId,
        ),
      );
      if (!tab) return;
      const closePlan = planWorkspaceTabClose({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        closingTabId: tab.id,
        scope: tabCloseScope,
        worktreeOf: tabWorktreeOf,
      });
      if (closePlan.action === "keep") onClearTabSession(tab.id);
      else onCloseTab(tab.id);
    },
    [
      onClearTabSession,
      onCloseTab,
      sessionsRef,
      tabCloseScope,
      tabWorktreeOf,
      tabsRef,
    ],
  );

  return {
    remoteProjectDialogOpen,
    setRemoteProjectDialogOpen,
    onSelectRemoteSession,
    onRemoteSessionDeleted,
  };
}

/** Applies a host snapshot to its remote shell session. */
export function useRemoteSnapshot({
  setSessions,
}: {
  setSessions: Dispatch<SetStateAction<Session[]>>;
}) {
  const lastRemoteSnapshot = useRef(new Map<string, HostSession>());
  return useCallback(
    (shellId: string, snapshot?: HostSession) => {
      if (!snapshot) {
        lastRemoteSnapshot.current.delete(shellId);
        setSessions((current) =>
          current.map((entry) =>
            entry.id === shellId
              ? {
                  ...entry,
                  title: trNow("app.remote_session_new"),
                  blocks: [],
                  busy: false,
                }
              : entry,
          ),
        );
        return;
      }
      if (lastRemoteSnapshot.current.get(shellId) === snapshot) return;
      lastRemoteSnapshot.current.set(shellId, snapshot);
      setSessions((current) => {
        const shell = current.find((entry) => entry.id === shellId);
        if (!shell) return current;
        const project = remoteProjectFor(shell.cwd);
        if (!project) return current;
        return current.map((entry) =>
          entry.id === shellId
            ? remoteSessionState(entry, snapshot, project)
            : entry,
        );
      });
    },
    [setSessions],
  );
}
