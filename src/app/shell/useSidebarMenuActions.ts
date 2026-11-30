import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { SessionFolder } from "../../features/sessions/model/sessionFolders";
import {
  addSessionToFolder,
  createFolderWithSessions,
  dissolveFolder,
  removeSessionFromFolder,
  saveReminderSessionsCollapsed,
  setFolderCollapsed,
  setFolderColor,
  setFolderCustomColor,
} from "../../features/sessions/model/sessionFolders";
import { reminderTime } from "../../features/sessions/model/sessionReminders";
import { copyText } from "../../platform/tauri/clipboard";

import { logError } from "../../shared/lib/log";

type Options = {
  sessionMenu: { sessionId: string } | null;
  closeSessionMenu: () => void;
  menuSessionIds: string[];
  menuSessions: readonly SessionSummary[];
  allMenuSessionsArchived: boolean;
  allMenuSessionsPinned: boolean;
  cwd: string;
  onCancelReminders?: (sessionIds: readonly string[]) => void;
  onSetReminders?: (sessionIds: readonly string[], dueAt: number) => void;
  setReminderSessionsCollapsed: (collapsed: boolean) => void;
  onPinSession?: (sessionId: string, pinned: boolean) => void;
  onPinSessions?: (sessionIds: readonly string[], pinned: boolean) => void;
  setRenamingSessionId: (id: string) => void;
  setLinkingSession: (session: SessionSummary | null) => void;
  sessionFolders: SessionFolder[];
  commitSessionFolders: (next: SessionFolder[]) => void;
  setRenamingFolderId: (id: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onArchiveSessions?: (sessionIds: readonly string[], archived: boolean) => void;
  onDeleteSession?: (sessionId: string) => void;
  onDeleteSessions?: (sessionIds: readonly string[]) => void;
  folderMenu: { folderId: string } | null;
  setFolderMenu: (menu: null) => void;
};

/** The session, folder and folder-color menu actions, with their store writes. */
export function useSidebarMenuActions({
  sessionMenu,
  closeSessionMenu,
  menuSessionIds,
  menuSessions,
  allMenuSessionsArchived,
  allMenuSessionsPinned,
  cwd,
  onCancelReminders,
  onSetReminders,
  setReminderSessionsCollapsed,
  onPinSession,
  onPinSessions,
  setRenamingSessionId,
  setLinkingSession,
  sessionFolders,
  commitSessionFolders,
  setRenamingFolderId,
  onArchiveSession,
  onArchiveSessions,
  onDeleteSession,
  onDeleteSessions,
  folderMenu,
  setFolderMenu,
}: Options) {
  const onSessionMenuPick = (id: string) => {
    if (!sessionMenu) return;
    const sessionId = sessionMenu.sessionId;
    const sessionIds = menuSessionIds;
    const providerSessionId = menuSessions[0]?.providerSessionId;
    const archived = allMenuSessionsArchived;
    const pinned = allMenuSessionsPinned;
    closeSessionMenu();
    if (id === "reminder:cancel") {
      onCancelReminders?.(sessionIds);
      return;
    }
    if (id.startsWith("reminder:")) {
      const dueAt = reminderTime(id);
      if (dueAt != null) {
        setReminderSessionsCollapsed(false);
        saveReminderSessionsCollapsed(cwd, false);
        onSetReminders?.(sessionIds, dueAt);
      }
      return;
    }
    if (id === "pin") {
      if (sessionIds.length > 1 && onPinSessions) {
        onPinSessions(sessionIds, !pinned);
      } else {
        for (const id of sessionIds) onPinSession?.(id, !pinned);
      }
      return;
    }
    if (id === "rename") {
      setRenamingSessionId(sessionId);
      return;
    }
    if (
      id === "copy-harness-session-id" ||
      id === "copy-kernelcode-session-id"
    ) {
      const value =
        id === "copy-harness-session-id" ? providerSessionId : sessionId;
      if (value) {
        void copyText(value).catch((error) => {
          logError("Failed to copy session ID:", error);
        });
      }
      return;
    }
    if (id === "link-work-item") {
      setLinkingSession(menuSessions[0] ?? null);
      return;
    }
    if (id === "folder-new") {
      const { folders, id: createdId } = createFolderWithSessions(
        sessionFolders,
        sessionIds,
      );
      if (!createdId) return;
      commitSessionFolders(folders);
      setRenamingFolderId(createdId);
      return;
    }
    if (id.startsWith("folder-add:")) {
      const folderId = id.slice("folder-add:".length);
      const folders = sessionIds.reduce(
        (current, id) => addSessionToFolder(current, folderId, id),
        sessionFolders,
      );
      commitSessionFolders(setFolderCollapsed(folders, folderId, false));
      return;
    }
    if (id === "folder-remove") {
      commitSessionFolders(
        sessionIds.reduce(
          (current, id) => removeSessionFromFolder(current, id),
          sessionFolders,
        ),
      );
      return;
    }
    if (id === "archive") {
      if (sessionIds.length > 1 && onArchiveSessions) {
        onArchiveSessions(sessionIds, !archived);
      } else {
        for (const id of sessionIds) onArchiveSession?.(id, !archived);
      }
      return;
    }
    if (id === "delete") {
      if (sessionIds.length > 1 && onDeleteSessions) {
        onDeleteSessions(sessionIds);
      } else {
        for (const id of sessionIds) onDeleteSession?.(id);
      }
    }
  };

  const onFolderMenuPick = (id: string) => {
    if (!folderMenu) return;
    const folderId = folderMenu.folderId;
    setFolderMenu(null);
    if (id === "rename") {
      setRenamingFolderId(folderId);
      return;
    }
    if (id === "ungroup") {
      commitSessionFolders(dissolveFolder(sessionFolders, folderId));
    }
  };

  const onFolderColorChange = (colorIndex: number | null) => {
    if (!folderMenu) return;
    commitSessionFolders(
      setFolderColor(sessionFolders, folderMenu.folderId, colorIndex),
    );
  };

  const onFolderCustomColorChange = (color: string) => {
    if (!folderMenu) return;
    commitSessionFolders(
      setFolderCustomColor(sessionFolders, folderMenu.folderId, color),
    );
  };

  return {
    onSessionMenuPick,
    onFolderMenuPick,
    onFolderColorChange,
    onFolderCustomColorChange,
  };
}
