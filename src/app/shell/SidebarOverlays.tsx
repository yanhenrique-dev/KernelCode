import type { ComponentProps } from "react";

import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import { ExplorerMenu } from "../../features/files/ui/ExplorerMenu";
import { InboxNotificationMenu } from "../../features/inbox/ui/InboxNotificationMenu";
import { LinkSessionWorkItemDialog } from "../../features/sessions/ui/LinkSessionWorkItemDialog";
import { SessionFiltersMenu } from "../../features/sessions/ui/SessionFiltersMenu";
import type { SessionSidebarFilters } from "../../features/sessions/model/sessionFilters";
import type { SessionFolder } from "../../features/sessions/model/sessionFolders";
import type { LinkedWorkItem } from "../../features/sessions/model/session";
import { FolderColorSwatches } from "./SidebarFolders";

type Swatches = ComponentProps<typeof FolderColorSwatches>;
type FilterMenu = ComponentProps<typeof SessionFiltersMenu>;

type Props = {
  insetInboxMenu: { x: number; y: number } | null;
  inboxProjectPaths: string[];
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onCloseInboxMenu: () => void;
  sessionMenu: { x: number; y: number } | null;
  sessionMenuItems: ExplorerMenuItem[];
  sessionMenuLabel: string;
  onSessionMenuPick: (id: string) => void;
  onCloseSessionMenu: () => void;
  folderMenu: { x: number; y: number } | null;
  folderMenuItems: ExplorerMenuItem[];
  folderMenuLabel: string;
  folder?: SessionFolder;
  onFolderColorChange: Swatches["onChange"];
  onFolderCustomColorChange: Swatches["onCustomChange"];
  onFolderMenuPick: (id: string) => void;
  onCloseFolderMenu: () => void;
  filterMenu: { x: number; y: number } | null;
  sessionHarnesses: FilterMenu["harnesses"];
  sessionFilters: SessionSidebarFilters;
  onSessionFiltersChange: (next: SessionSidebarFilters) => void;
  onCloseFilterMenu: () => void;
  linkingSession: { id: string; linkedWorkItem?: LinkedWorkItem } | null;
  linkingSessionTitle: string;
  onSaveLinkedWorkItem: (item: LinkedWorkItem | undefined) => void;
  onCloseLinkDialog: () => void;
};

/** The sidebar's floating menus and the link-work-item dialog. */
export function SidebarOverlays({
  insetInboxMenu,
  inboxProjectPaths,
  onOpenNotificationSettings,
  onCloseInboxMenu,
  sessionMenu,
  sessionMenuItems,
  sessionMenuLabel,
  onSessionMenuPick,
  onCloseSessionMenu,
  folderMenu,
  folderMenuItems,
  folderMenuLabel,
  folder,
  onFolderColorChange,
  onFolderCustomColorChange,
  onFolderMenuPick,
  onCloseFolderMenu,
  filterMenu,
  sessionHarnesses,
  sessionFilters,
  onSessionFiltersChange,
  onCloseFilterMenu,
  linkingSession,
  linkingSessionTitle,
  onSaveLinkedWorkItem,
  onCloseLinkDialog,
}: Props) {
  return (
    <>
      {insetInboxMenu ? (
        <InboxNotificationMenu
          {...insetInboxMenu}
          projectPaths={inboxProjectPaths}
          onOpenSettings={onOpenNotificationSettings}
          onClose={onCloseInboxMenu}
        />
      ) : null}
      {sessionMenu ? (
        <ExplorerMenu
          x={sessionMenu.x}
          y={sessionMenu.y}
          items={sessionMenuItems}
          ariaLabel={sessionMenuLabel}
          onPick={onSessionMenuPick}
          onClose={onCloseSessionMenu}
        />
      ) : null}
      {folderMenu ? (
        <ExplorerMenu
          x={folderMenu.x}
          y={folderMenu.y}
          items={folderMenuItems}
          ariaLabel={folderMenuLabel}
          width={260}
          header={
            <FolderColorSwatches
              colorIndex={folder?.colorIndex}
              customColor={folder?.customColor}
              onChange={onFolderColorChange}
              onCustomChange={onFolderCustomColorChange}
            />
          }
          onPick={onFolderMenuPick}
          onClose={onCloseFolderMenu}
        />
      ) : null}
      {filterMenu ? (
        <SessionFiltersMenu
          x={filterMenu.x}
          y={filterMenu.y}
          harnesses={sessionHarnesses}
          filters={sessionFilters}
          onChange={onSessionFiltersChange}
          onClose={onCloseFilterMenu}
        />
      ) : null}
      {linkingSession ? (
        <LinkSessionWorkItemDialog
          initial={linkingSession.linkedWorkItem}
          sessionTitle={linkingSessionTitle}
          onSave={onSaveLinkedWorkItem}
          onClose={onCloseLinkDialog}
        />
      ) : null}
    </>
  );
}
