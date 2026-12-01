/**
 * Sidebar session folders: the public surface stays here while the pure
 * building blocks live in focused modules next to it.
 */
export type {
  SessionFolder,
  SessionFolderTarget,
  SessionListDropTarget,
  SessionListEntry,
} from "./sessionFoldersTypes";

export {
  buildSessionList,
  folderAccent,
  folderContaining,
  folderShellFill,
  mergeFolderSessionSummaries,
  sessionListNavigationIds,
  ungroupedSessions,
  uniqueFolderName,
} from "./sessionFoldersList";

export {
  addSessionToFolder,
  applySessionListDrop,
  createFolderWithSessions,
  dissolveFolder,
  placeSessionInFolder,
  pruneSessionFolders,
  removeSessionFromFolder,
  renameFolder,
  reorderSessionFolders,
  setFolderCollapsed,
  setFolderColor,
  setFolderCustomColor,
} from "./sessionFoldersMembership";

export {
  loadPinnedSessionsCollapsed,
  loadReminderSessionsCollapsed,
  loadSessionFolders,
  rebaseSessionFolderSettings,
  savePinnedSessionsCollapsed,
  saveReminderSessionsCollapsed,
  saveSessionFolders,
  subscribeSessionFolders,
} from "./sessionFoldersStorage";
