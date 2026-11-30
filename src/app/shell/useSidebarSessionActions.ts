import type { MouseEvent as ReactMouseEvent } from "react";

import {
  addSessionToFolder,
  applySessionListDrop,
  savePinnedSessionsCollapsed,
  saveReminderSessionsCollapsed,
  saveSessionFolders,
  setFolderCollapsed,
  type SessionFolder,
  type SessionListDropTarget,
} from "../../features/sessions/model/sessionFolders";
import type { SessionSidebarFilters } from "../../features/sessions/model/sessionFilters";
import { saveSessionSidebarFilters } from "../../features/sessions/model/sessionFilters";
import type { LinkedWorkItem } from "../../features/sessions/model/session";
import type { PaneEdge } from "../../features/workspace/model/layout";
import { useSessionCardActions } from "./useSessionCardActions";
import type { SidebarSessionState } from "./useSidebarSessionState";

/** Width the session filters popover is positioned against. */
const SESSION_FILTER_MENU_WIDTH = 228;

type Options = {
  cwd: string;
  onNew?: () => string | void;
  state: SidebarSessionState;
  commitSessionFolders: (next: SessionFolder[]) => void;
  onSessionCardSelect: (
    sessionId: string,
    event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
  ) => void;
  onSessionContextMenu: (
    sessionId: string,
    event: ReactMouseEvent<HTMLDivElement>,
  ) => void;
  onOpenInboxItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onPrefetchSession?: (sessionId: string) => void;
  onPlaceSessionOnPane?: (
    sessionId: string,
    targetId: string,
    edge: PaneEdge,
  ) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onDeleteSession?: (sessionId: string) => void;
};

/**
 * Session list interactions that are not context menus: new sessions inside
 * folders, drag/drop grouping, card handlers and the filter popover.
 */
export function useSidebarSessionActions({
  cwd,
  onNew,
  state,
  commitSessionFolders,
  onSessionCardSelect,
  onSessionContextMenu,
  onOpenInboxItem,
  onPrefetchSession,
  onPlaceSessionOnPane,
  onArchiveSession,
  onDeleteSession,
}: Options) {
  const onNewInFolder = (folderId: string) => {
    const sessionId = onNew?.();
    if (!sessionId) return;
    state.pendingFolderSessionIds.current.add(sessionId);
    state.setSearchQuery("");
    state.setSessionFolders((current) => {
      const next = setFolderCollapsed(
        addSessionToFolder(current, folderId, sessionId),
        folderId,
        false,
      );
      saveSessionFolders(cwd, next);
      return next;
    });
  };

  const onSessionListDrop = (
    draggedId: string,
    target: SessionListDropTarget,
  ) => {
    const { folders, createdId } = applySessionListDrop(
      state.sessionFolders,
      draggedId,
      target,
    );
    if (folders === state.sessionFolders) return;
    commitSessionFolders(folders);
    if (createdId) state.setRenamingFolderId(createdId);
  };

  const isSessionDrop = (kind: "folder" | "session", id: string) =>
    state.sessionDrop?.kind === kind && state.sessionDrop.id === id;

  const cardActions = useSessionCardActions({
    onSessionCardSelect,
    onOpenInboxItem,
    onPrefetchSession,
    onPlaceSessionOnPane,
    onSessionListDrop,
    onSessionContextMenu,
    onArchiveSession,
    setRenamingSessionId: state.setRenamingSessionId,
    onDeleteSession,
  });

  const onSessionFiltersChange = (next: SessionSidebarFilters) => {
    state.setSessionFilters(next);
    saveSessionSidebarFilters(next);
  };

  const onFilterButtonClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (state.filterMenu) {
      state.setFilterMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    state.setSessionMenu(null);
    state.setFolderMenu(null);
    state.setFilterMenu({
      x: rect.right - SESSION_FILTER_MENU_WIDTH,
      y: rect.bottom + 2,
    });
  };

  const onToggleCollapsed = (reminders: boolean, collapsed: boolean) => {
    if (reminders) {
      state.setReminderSessionsCollapsed(collapsed);
      saveReminderSessionsCollapsed(cwd, collapsed);
      return;
    }
    state.setPinnedSessionsCollapsed(collapsed);
    savePinnedSessionsCollapsed(cwd, collapsed);
  };

  return {
    onNewInFolder,
    onSessionListDrop,
    isSessionDrop,
    cardActions,
    onSessionFiltersChange,
    onFilterButtonClick,
    onToggleCollapsed,
  };
}

export type SidebarSessionActions = ReturnType<typeof useSidebarSessionActions>;
