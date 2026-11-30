import type { Dispatch, RefObject, SetStateAction } from "react";

import type { WorkspaceTabCloseScope } from "../../features/workspace/model/workspaceTabGroups";
import {
  mergeHistorySummary,
  summaryFromSession,
} from "../../features/sessions/data/sessionHistory";
import { rememberLoadedSession } from "../../features/sessions/data/sessionCache";
import {
  shouldPersistSession,
  type SessionSummary,
} from "../../features/sessions/data/sessionStore";
import {
  filesInWorkspaceTabs,
  isFilesystemTab,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import type { Session } from "../../features/sessions/model/session";
import { releaseOrchestrationWorker } from "../../features/orchestration/model/orchestrationWorkspace";
import { confirmCloseTerminals } from "../../features/terminal/model/terminalClose";
import { useSessionRemoval } from "../hooks/useSessionRemoval";
import { trNow } from "../model/localeNow";
import { confirmDiscardUnsaved } from "./useWindowCloseGuard";

type Options = {
  sessionsRef: RefObject<Session[]>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  dirtyFilesRef: RefObject<Set<string>>;
  loadedSessionCache: RefObject<Map<string, Session>>;
  sessionLoads: RefObject<Map<string, Promise<Session | null>>>;
  pendingPersist: RefObject<Map<string, Session>>;
  lastPersisted: RefObject<Map<string, string>>;
  removingSessionIds: RefObject<Set<string>>;
  switchingWorktrees: RefObject<Map<string, string>>;
  deleteConfirmationPending: RefObject<boolean>;
  history: readonly SessionSummary[];
  sidebarCwd: string;
  tabCloseScope: WorkspaceTabCloseScope;
  purgeProviderSession: (sessionId: string) => Promise<void>;
  purgeProviderSessionQuietly: (sessionId: string) => Promise<void>;
  openSessionDeleteDialog: (sessionId: string) => Promise<boolean>;
  stopSessionForRemoval: (sessionId: string) => Promise<Session | undefined>;
  invalidateLoadedSession: (sessionId: string) => void;
  refreshHistory: (cwd: string) => Promise<void>;
  activateTab: (
    tabId: string,
    paneId?: string,
    reason?: "session" | "workspace",
  ) => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  setHistory: Dispatch<SetStateAction<SessionSummary[]>>;
  setStoredLinkedSessions: Dispatch<SetStateAction<SessionSummary[]>>;
  setDirtyFiles: Dispatch<SetStateAction<Set<string>>>;
};

/**
 * One archive/delete transaction, including the unsaved-file and terminal
 * confirmations that precede closing its panes.
 */
export function useSessionRemovalTransaction({
  sessionsRef,
  tabsRef,
  activeTabIdRef,
  dirtyFilesRef,
  loadedSessionCache,
  sessionLoads,
  pendingPersist,
  lastPersisted,
  removingSessionIds,
  switchingWorktrees,
  deleteConfirmationPending,
  history,
  sidebarCwd,
  tabCloseScope,
  purgeProviderSession,
  purgeProviderSessionQuietly,
  openSessionDeleteDialog,
  stopSessionForRemoval,
  invalidateLoadedSession,
  refreshHistory,
  activateTab,
  setSessions,
  setTabs,
  setComposerFocused,
  setHistory,
  setStoredLinkedSessions,
  setDirtyFiles,
}: Options) {
  const { onRemoveHistorySession } = useSessionRemoval({
    sessionsRef,
    history,
    sidebarCwd,
    tabCloseScope,
    locks: {
      removing: removingSessionIds,
      switchingWorktrees,
      deleteConfirmationPending,
    },
    persistence: {
      invalidateLoadedSession,
      pendingPersist,
    },
    provider: {
      purgeProviderSession,
      purgeProviderSessionQuietly,
    },
    openSessionDeleteDialog,
    workspace: {
      snapshot: () => ({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        activeTabId: activeTabIdRef.current,
        dirtyFiles: dirtyFilesRef.current,
      }),
      apply: (change) => {
        if (change.type === "stopped") {
          const next = sessionsRef.current.map((session) =>
            session.id === change.session.id ? change.session : session,
          );
          sessionsRef.current = next;
          setSessions(next);
          return;
        }

        if (change.type === "orchestrationReleased") {
          const released = sessionsRef.current.map((session) =>
            releaseOrchestrationWorker(session, change.leadId),
          );
          sessionsRef.current = released;
          setSessions(released);
          for (const [id, cached] of loadedSessionCache.current) {
            if (releaseOrchestrationWorker(cached, change.leadId) !== cached)
              invalidateLoadedSession(id);
          }
          // Pending reads may still carry the deleted lead's ownership.
          for (const id of sessionLoads.current.keys()) {
            invalidateLoadedSession(id);
          }
          for (const [id, pending] of pendingPersist.current) {
            pendingPersist.current.set(
              id,
              releaseOrchestrationWorker(pending, change.leadId),
            );
          }
          const releaseSummary = (entry: SessionSummary) =>
            entry.orchestrationLeadId === change.leadId
              ? { ...entry, orchestrationLeadId: undefined }
              : entry;
          setHistory((current) => current.map(releaseSummary));
          setStoredLinkedSessions((current) => current.map(releaseSummary));
          return;
        }

        const { removal, sessionId } = change;
        lastPersisted.current.delete(sessionId);
        pendingPersist.current.delete(sessionId);
        const closingFiles = filesInWorkspaceTabs(removal.closedTabs);
        setDirtyFiles((current) => {
          const next = new Set(current);
          for (const file of closingFiles) next.delete(file.id);
          return next;
        });
        sessionsRef.current = removal.sessions;
        tabsRef.current = removal.tabs;
        setSessions(removal.sessions);
        setTabs(removal.tabs);
        if (removal.activeTabId !== activeTabIdRef.current) {
          activateTab(removal.activeTabId);
        }
        const activeTab = removal.tabs.find(
          (tab) => tab.id === removal.activeTabId,
        );
        setComposerFocused(
          removal.sessions.some(
            (session) => session.id === activeTab?.focusedId,
          ),
        );
        if (change.mode === "archive") {
          if (change.session && shouldPersistSession(change.session)) {
            rememberLoadedSession(loadedSessionCache.current, change.session);
          }
          const summary = history.find((entry) => entry.id === sessionId);
          const archived =
            change.savedSummary ??
            summary ??
            (change.session && summaryFromSession(change.session));
          if (archived) {
            setHistory((current) =>
              mergeHistorySummary(current, {
                ...archived,
                archived: true,
              }),
            );
          }
        } else {
          setHistory((current) =>
            current.filter((entry) => entry.id !== sessionId),
          );
          void refreshHistory(sidebarCwd);
        }
      },
      confirm: async (closedTabs, removalMode) => {
        const files = filesInWorkspaceTabs(closedTabs);
        const unsaved = files.some(
          (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
        );
        if (
          unsaved &&
          !(await confirmDiscardUnsaved(
            trNow(
              removalMode === "archive"
                ? "app.archive_confirm_unsaved"
                : "app.delete_confirm_unsaved",
            ),
          ))
        )
          return false;
        const terminals = files.filter((file) => file.terminal);
        return (
          terminals.length === 0 || (await confirmCloseTerminals(terminals))
        );
      },
    },
    stop: stopSessionForRemoval,
  });

  return { onRemoveHistorySession };
}
