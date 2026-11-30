import { useLocale } from "../../shared/lib/locale";
import { collectRailProjects } from "../../features/projects/model/recents";
import { sessionDisplayTitle } from "../../features/sessions/model/session";
import { SidebarOverlays } from "./SidebarOverlays";
import { useSidebarRuntime } from "./SidebarRoot";

/** The floating session/folder/filter menus, inbox menu and link dialog. */
export function SidebarOverlaysHost() {
  const { t } = useLocale();
  const runtime = useSidebarRuntime();
  const {
    cwd,
    recents,
    onOpenNotificationSettings,
    sessionMenu,
    sessionMenuItems,
    multipleMenuSessions,
    menuSessionIds,
    onSessionMenuPick,
    closeSessionMenu,
    folderMenu,
    folderMenuItems,
    menuFolder,
    onFolderColorChange,
    onFolderCustomColorChange,
    onFolderMenuPick,
    setFolderMenu,
    filterMenu,
    sessionHarnesses,
    sessionFilters,
    onSessionFiltersChange,
    setFilterMenu,
    linkingSession,
    setLinkingSession,
    onSetSessionLinkedWorkItem,
  } = runtime;

  return (
    <SidebarOverlays
      insetInboxMenu={runtime.insetInboxMenu}
      inboxProjectPaths={[...collectRailProjects(recents, cwd).keys()]}
      onOpenNotificationSettings={onOpenNotificationSettings}
      onCloseInboxMenu={() => {
        runtime.setInsetInboxMenu(null);
        runtime.insetInboxTrigger.current?.focus();
      }}
      sessionMenu={sessionMenu}
      sessionMenuItems={sessionMenuItems}
      sessionMenuLabel={
        multipleMenuSessions
          ? t("shell.sidebar.selected_session_actions", {
              count: menuSessionIds.length,
            })
          : t("shell.sidebar.session_actions")
      }
      onSessionMenuPick={onSessionMenuPick}
      onCloseSessionMenu={closeSessionMenu}
      folderMenu={folderMenu}
      folderMenuItems={folderMenuItems}
      folderMenuLabel={t("shell.sidebar.folder_actions")}
      folder={menuFolder}
      onFolderColorChange={onFolderColorChange}
      onFolderCustomColorChange={onFolderCustomColorChange}
      onFolderMenuPick={onFolderMenuPick}
      onCloseFolderMenu={() => setFolderMenu(null)}
      filterMenu={filterMenu}
      sessionHarnesses={sessionHarnesses}
      sessionFilters={sessionFilters}
      onSessionFiltersChange={onSessionFiltersChange}
      onCloseFilterMenu={() => setFilterMenu(null)}
      linkingSession={linkingSession}
      linkingSessionTitle={
        linkingSession
          ? sessionDisplayTitle(linkingSession.title, linkingSession.harness, t)
          : ""
      }
      onSaveLinkedWorkItem={(item) => {
        if (!linkingSession) return;
        onSetSessionLinkedWorkItem?.(linkingSession.id, item);
        setLinkingSession(null);
      }}
      onCloseLinkDialog={() => setLinkingSession(null)}
    />
  );
}
