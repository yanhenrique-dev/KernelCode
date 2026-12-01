import {
  useCallback,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { Session } from "../../features/sessions/model/session";
import { formatSessionTitle } from "../../features/sessions/model/session";
import {
  getSession,
  persistFingerprint,
  upsertSession,
} from "../../features/sessions/data/sessionStore";
import { rememberLoadedSession } from "../../features/sessions/data/sessionCache";
import { renameProviderSessionQuietly } from "../model/providerSessionRename";
import type { LinkedSessionUpdate } from "../../features/inbox/model/linkedSessionUpdates";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { monoForSession } from "../../features/monos/model/mono";
import {
  looksLikeProject,
  normalizeProjectPath,
} from "../../features/projects/model/recents";
import { newTab } from "../../features/workspace/model/layout";
import {
  loadSessionFolders,
  placeSessionInFolder,
  saveSessionFolders,
  type SessionFolderTarget,
} from "../../features/sessions/model/sessionFolders";
import { isRemoteProjectPath } from "../../features/projects/model/recents";
import { remoteSessionFor } from "../../features/connections/model/connections";

type Options = {
  sessionsRef: RefObject<Session[]>;
  loadedSessionCache: RefObject<Map<string, Session>>;
  lastPersisted: RefObject<Map<string, string>>;
  linkedSessionUpdatesRef: RefObject<ReadonlyMap<string, LinkedSessionUpdate>>;
  sidebarCwd: string;
  workspaceNavigation: { cancel: () => void };
  ensureOpenSession: (sessionId: string) => Promise<Session | null>;
  focusOpenSession: (sessionId: string) => boolean;
  replaceBlankPaneWithSession: (session: Session) => boolean;
  revealLinkedSessionUpdate: (
    sessionId: string,
    update: LinkedSessionUpdate,
  ) => void;
  appendTab: (tab: ReturnType<typeof newTab>, cwd?: string) => void;
  invalidateLoadedSession: (sessionId: string) => void;
  persistSession: (session: Session) => void;
  refreshHistory: (cwd: string) => Promise<void>;
  onOpenMono: (monoId: string) => Promise<void>;
  setInspectedWorkerId: Dispatch<SetStateAction<string | null>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setProjectCwd: Dispatch<SetStateAction<string>>;
  setActiveTabId: (id: string) => void;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
};

/**
 * Session menu actions: opening a history/remote row and renaming it from the
 * sidebar. Both are also reachable from the command palette.
 */
export function useSessionMenuActions({
  sessionsRef,
  loadedSessionCache,
  lastPersisted,
  linkedSessionUpdatesRef,
  sidebarCwd,
  workspaceNavigation,
  ensureOpenSession,
  focusOpenSession,
  replaceBlankPaneWithSession,
  revealLinkedSessionUpdate,
  appendTab,
  invalidateLoadedSession,
  persistSession,
  refreshHistory,
  onOpenMono,
  setInspectedWorkerId,
  setSessions,
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  setSettingsOpen,
  setProjectCwd,
  setActiveTabId,
  setComposerFocused,
}: Options) {
  const cancel = workspaceNavigation.cancel;
  const selectionGeneration = useRef(0);
  const onSelectHistorySession = useCallback(
    async (sessionId: string) => {
      cancel();
      const generation = ++selectionGeneration.current;
      const isCurrent = () => selectionGeneration.current === generation;
      let session = await ensureOpenSession(sessionId);
      if (!isCurrent() || !session || session.inboxAsk) return;
      const mono = monoForSession(session.id);
      if (mono) {
        await onOpenMono(mono.id);
        return;
      }
      const parentId =
        session.orchestrationLeadId ??
        orchestrator.forSession(sessionId)?.leadId;
      if (parentId && parentId !== sessionId) {
        session = await ensureOpenSession(parentId);
        if (!isCurrent() || !session) return;
        setInspectedWorkerId(sessionId);
      }
      setSearchViewOpen(false);
      setSettingsOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);
      if (looksLikeProject(session.cwd))
        setProjectCwd(normalizeProjectPath(session.cwd));
      const linkedUpdate = linkedSessionUpdatesRef.current.get(session.id);
      if (focusOpenSession(session.id)) {
        if (linkedUpdate) revealLinkedSessionUpdate(session.id, linkedUpdate);
        return;
      }
      if (replaceBlankPaneWithSession(session)) {
        if (linkedUpdate) revealLinkedSessionUpdate(session.id, linkedUpdate);
        return;
      }
      const tab = newTab(session.id);
      appendTab(tab, session.cwd);
      setActiveTabId(tab.id);
      setComposerFocused(true);
      if (linkedUpdate) revealLinkedSessionUpdate(session.id, linkedUpdate);
    },
    [
      appendTab,
      ensureOpenSession,
      focusOpenSession,
      linkedSessionUpdatesRef,
      onOpenMono,
      replaceBlankPaneWithSession,
      revealLinkedSessionUpdate,
      setActiveTabId,
      setAutomationsViewOpen,
      setComposerFocused,
      setInboxViewOpen,
      setInspectedWorkerId,
      setNotesViewOpen,
      setProjectCwd,
      setSearchViewOpen,
      setSettingsOpen,
      cancel,
    ],
  );

  const onRenameHistorySession = useCallback(
    async (sessionId: string, displayTitle: string) => {
      const trimmed = displayTitle.trim();
      if (!trimmed) return;
      invalidateLoadedSession(sessionId);

      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (open) {
        const title = formatSessionTitle(open.harness, trimmed);
        const updated = { ...open, title };
        setSessions((prev) =>
          prev.map((session) => (session.id === sessionId ? updated : session)),
        );
        loadedSessionCache.current.delete(sessionId);
        persistSession(updated);
        renameProviderSessionQuietly({
          sessionId,
          harness: open.harness,
          cwd: open.cwd,
          providerSessionId: open.providerSessionId,
          title: trimmed,
        });
      } else {
        const restored = await getSession(sessionId).catch(() => null);
        if (!restored) {
          void refreshHistory(sidebarCwd);
          return;
        }
        const updated = {
          ...restored,
          title: formatSessionTitle(restored.harness, trimmed),
        };
        const saved = await upsertSession(updated).catch(() => null);
        if (saved) {
          rememberLoadedSession(loadedSessionCache.current, updated);
          lastPersisted.current.set(sessionId, persistFingerprint(updated));
        }
        renameProviderSessionQuietly({
          sessionId,
          harness: restored.harness,
          cwd: restored.cwd,
          providerSessionId: restored.providerSessionId,
          title: trimmed,
        });
      }
      void refreshHistory(sidebarCwd);
    },
    [
      invalidateLoadedSession,
      lastPersisted,
      loadedSessionCache,
      persistSession,
      refreshHistory,
      sessionsRef,
      setSessions,
      sidebarCwd,
    ],
  );

  const onPlaceSessionInFolder = useCallback(
    (sessionId: string, target: SessionFolderTarget) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!source || !looksLikeProject(source.cwd)) return;
      const folders = loadSessionFolders(source.cwd);
      if (
        target.kind === "existing" &&
        !folders.some((folder) => folder.id === target.folderId)
      ) {
        return;
      }
      saveSessionFolders(
        source.cwd,
        placeSessionInFolder(
          folders,
          isRemoteProjectPath(source.cwd)
            ? (remoteSessionFor(sessionId) ?? sessionId)
            : sessionId,
          target,
        ),
      );
    },
    [sessionsRef],
  );

  return {
    onSelectHistorySession,
    onRenameHistorySession,
    onPlaceSessionInFolder,
  };
}
