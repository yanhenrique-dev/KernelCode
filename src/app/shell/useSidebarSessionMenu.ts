import {
  useCallback,
  useEffect,
  useMemo,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  type SetStateAction,
} from "react";

import type { Translate } from "../../shared/lib/locale";
import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import type { LinkedWorkItem } from "../../features/sessions/model/session";
import type { SessionFolder } from "../../features/sessions/model/sessionFolders";
import type { SessionReminder } from "../../features/sessions/model/sessionReminders";
import { folderContaining } from "../../features/sessions/model/sessionFolders";
import { orderedSessionActionIds } from "../../features/sessions/model/sessionSelection";
import { buildSessionMenuItems } from "./sessionMenuItems";
import { useSidebarMenuActions } from "./useSidebarMenuActions";
import type { SidebarSessionState } from "./useSidebarSessionState";
import type { SidebarSessionModel } from "./useSidebarSessionModel";

type Options = {
  cwd: string;
  reminders: readonly SessionReminder[];
  t: Translate;
  state: SidebarSessionState;
  model: SidebarSessionModel;
  selectedSessionIds: Set<string>;
  setSelectedSessionIds: Dispatch<SetStateAction<Set<string>>>;
  contextSelectionRef: MutableRefObject<boolean>;
  selectionAnchorRef: MutableRefObject<string | null>;
  commitSessionFolders: (next: SessionFolder[]) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onArchiveSessions?: (
    sessionIds: readonly string[],
    archived: boolean,
  ) => void;
  onPinSession?: (sessionId: string, pinned: boolean) => void;
  onPinSessions?: (sessionIds: readonly string[], pinned: boolean) => void;
  onSetSessionLinkedWorkItem?: (
    sessionId: string,
    item: LinkedWorkItem | undefined,
  ) => void;
  onSetReminders?: (sessionIds: readonly string[], dueAt: number) => void;
  onCancelReminders?: (sessionIds: readonly string[]) => void;
  onDeleteSession?: (sessionId: string) => void;
  onDeleteSessions?: (sessionIds: readonly string[]) => void;
};

/**
 * The session and folder context menus: which sessions a menu targets, its
 * items, the handlers that open it, and the actions it runs.
 */
export function useSidebarSessionMenu({
  cwd,
  reminders,
  t,
  state,
  model,
  selectedSessionIds,
  setSelectedSessionIds,
  contextSelectionRef,
  selectionAnchorRef,
  commitSessionFolders,
  onRenameSession,
  onArchiveSession,
  onArchiveSessions,
  onPinSession,
  onPinSessions,
  onSetSessionLinkedWorkItem,
  onSetReminders,
  onCancelReminders,
  onDeleteSession,
  onDeleteSessions,
}: Options) {
  const { setSessionMenu, setFolderMenu, setFilterMenu, sessionsScrollRef } =
    state;
  const listedSessionsById = useMemo(
    () => new Map(model.listedSessions.map((session) => [session.id, session])),
    [model.listedSessions],
  );
  const menuSessionId = state.sessionMenu?.sessionId;
  const menuSessionIds = useMemo(
    () =>
      menuSessionId
        ? orderedSessionActionIds(
            menuSessionId,
            selectedSessionIds,
            model.sessionNavigationIds,
          )
        : [],
    [menuSessionId, selectedSessionIds, model.sessionNavigationIds],
  );
  const menuSessions = useMemo(
    () =>
      menuSessionIds.flatMap((sessionId) => {
        const session = listedSessionsById.get(sessionId);
        return session ? [session] : [];
      }),
    [menuSessionIds, listedSessionsById],
  );
  const multipleMenuSessions = menuSessionIds.length > 1;
  const menuSessionIdSet = useMemo(
    () => new Set(menuSessionIds),
    [menuSessionIds],
  );
  const menuReminderTimes = useMemo(
    () => [
      ...new Set(
        reminders
          .filter((reminder) => menuSessionIdSet.has(reminder.sessionId))
          .map((reminder) => reminder.dueAt),
      ),
    ],
    [reminders, menuSessionIdSet],
  );
  const allMenuSessionsPinned = useMemo(
    () =>
      menuSessions.length > 0 &&
      menuSessions.every((session) => session.pinned),
    [menuSessions],
  );
  const allMenuSessionsArchived = useMemo(
    () =>
      menuSessions.length > 0 &&
      menuSessions.every((session) => session.archived),
    [menuSessions],
  );
  const menuSessionFolder = useMemo(
    () =>
      menuSessionIds.length === 1
        ? folderContaining(state.sessionFolders, menuSessionIds[0])
        : undefined,
    [menuSessionIds, state.sessionFolders],
  );
  const anyMenuSessionFoldered = useMemo(
    () =>
      menuSessionIds.some((sessionId) =>
        state.sessionFolders.some((folder) =>
          folder.sessionIds.includes(sessionId),
        ),
      ),
    [menuSessionIds, state.sessionFolders],
  );
  const canRemoveMenuSessionsFromFolders = multipleMenuSessions
    ? anyMenuSessionFoldered
    : !!menuSessionFolder;
  const folderMenuId = state.folderMenu?.folderId;
  const menuFolder = folderMenuId
    ? state.sessionFolders.find((folder) => folder.id === folderMenuId)
    : undefined;
  const folderMenuItems = useMemo<ExplorerMenuItem[]>(
    () =>
      state.folderMenu
        ? [
            {
              kind: "item",
              id: "rename",
              label: t("shell.sidebar.rename"),
              shortcut: "F2",
            },
            { kind: "sep" },
            { kind: "item", id: "ungroup", label: t("shell.sidebar.ungroup") },
          ]
        : [],
    [state.folderMenu, t],
  );
  const sessionMenuItems = state.sessionMenu
    ? buildSessionMenuItems({
        t,
        menuSessions,
        menuSessionIds,
        multipleMenuSessions,
        allMenuSessionsPinned,
        allMenuSessionsArchived,
        menuReminderTimes,
        canRemoveMenuSessionsFromFolders,
        sessionFolders: state.sessionFolders,
        canCancelReminders: !!onCancelReminders,
        canPin: !!(onPinSession || onPinSessions),
        canRename: !!onRenameSession,
        canLinkWorkItem: !!onSetSessionLinkedWorkItem,
        canSetReminders: !!onSetReminders,
        canArchive: !!(onArchiveSession || onArchiveSessions),
        canDelete: !!(onDeleteSession || onDeleteSessions),
      })
    : [];
  const onSessionContextMenu = (
    sessionId: string,
    e: ReactMouseEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    contextSelectionRef.current = !selectedSessionIds.has(sessionId);
    if (contextSelectionRef.current) {
      setSelectedSessionIds(new Set([sessionId]));
    }
    setFilterMenu(null);
    setFolderMenu(null);
    setSessionMenu({ x: e.clientX, y: e.clientY, sessionId });
  };

  const closeSessionMenu = useCallback(() => {
    setSessionMenu(null);
    if (!contextSelectionRef.current) return;
    contextSelectionRef.current = false;
    selectionAnchorRef.current = null;
    setSelectedSessionIds(new Set());
  }, [
    contextSelectionRef,
    selectionAnchorRef,
    setSelectedSessionIds,
    setSessionMenu,
  ]);

  useEffect(() => {
    if (!state.sessionMenu && !state.folderMenu && !state.filterMenu) return;
    const onScroll = () => {
      closeSessionMenu();
      setFolderMenu(null);
      setFilterMenu(null);
    };
    const scrollParent = sessionsScrollRef.current ?? window;
    scrollParent.addEventListener("scroll", onScroll, true);
    return () => scrollParent.removeEventListener("scroll", onScroll, true);
  }, [
    state.sessionMenu,
    state.folderMenu,
    state.filterMenu,
    closeSessionMenu,
    setFolderMenu,
    setFilterMenu,
    sessionsScrollRef,
  ]);

  const onFolderContextMenu = (
    folderId: string,
    e: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setFilterMenu(null);
    setSessionMenu(null);
    setFolderMenu({ x: e.clientX, y: e.clientY, folderId });
  };

  const {
    onSessionMenuPick,
    onFolderMenuPick,
    onFolderColorChange,
    onFolderCustomColorChange,
  } = useSidebarMenuActions({
    sessionMenu: state.sessionMenu,
    closeSessionMenu,
    menuSessionIds,
    menuSessions,
    allMenuSessionsArchived,
    allMenuSessionsPinned,
    cwd,
    onCancelReminders,
    onSetReminders,
    setReminderSessionsCollapsed: state.setReminderSessionsCollapsed,
    onPinSession,
    onPinSessions,
    setRenamingSessionId: state.setRenamingSessionId,
    setLinkingSession: state.setLinkingSession,
    sessionFolders: state.sessionFolders,
    commitSessionFolders,
    setRenamingFolderId: state.setRenamingFolderId,
    onArchiveSession,
    onArchiveSessions,
    onDeleteSession,
    onDeleteSessions,
    folderMenu: state.folderMenu,
    setFolderMenu: state.setFolderMenu,
  });

  return {
    menuSessionIds,
    menuSessions,
    multipleMenuSessions,
    menuReminderTimes,
    menuFolder,
    folderMenuItems,
    sessionMenuItems,
    onSessionContextMenu,
    closeSessionMenu,
    onFolderContextMenu,
    onSessionMenuPick,
    onFolderMenuPick,
    onFolderColorChange,
    onFolderCustomColorChange,
  };
}

export type SidebarSessionMenu = ReturnType<typeof useSidebarSessionMenu>;
