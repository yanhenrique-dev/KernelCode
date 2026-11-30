import type { ReactNode } from "react";

import { Inbox, StickyNote, Zap } from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { MonoRailSection } from "./MonoRailSection";
import { SidebarNavList } from "./SidebarNavigation";
import { SidebarSessionList } from "./SidebarSessionList";
import {
  SidebarNoProject,
  SidebarSessionsPlaceholder,
} from "./SidebarSessionStates";
import { useSidebarRuntime } from "./SidebarRoot";

type Props = {
  sessionsLabel: ReactNode;
  sessionsFilterButton: ReactNode;
};

/** The scrollable body of the session sidebar: app views, Monos, project and
 * session rows, or the empty/loading state that stands in for them. */
export function SidebarSessionsPane({
  sessionsLabel,
  sessionsFilterButton,
}: Props) {
  const { t } = useLocale();
  const runtime = useSidebarRuntime();
  const {
    inset,
    onSearch,
    searchActive,
    onOpenInbox,
    inboxActive,
    inboxUnseen,
    notesEnabled,
    onOpenNotes,
    notesActive,
    onOpenAutomations,
    automationsActive,
    headerProjectMenu,
    setInsetInboxMenu,
    insetInboxTrigger,
    railMonos,
    inProject,
    cwd,
    onOpenProject,
    pendingFirstLoad,
    status,
    projectSessions,
    visibleSessions,
    narrowedByUser,
    searchNarrowed,
    remoteProject,
    machineConnected,
    sessionListEntries,
    firstGroupIndex,
    firstLooseSessionIndex,
    groupFollows,
    looseSessionLabels,
    busySessionIds,
    unseenFinishedIds,
    approvalSessionIds,
    sessionInsertMotion,
    hasMoreSessions,
    loadMoreRef,
    visibleFolderIds,
    folderSortable,
    renamingFolderId,
    setRenamingFolderId,
    renamingSessionId,
    setRenamingSessionId,
    sessionFolders,
    commitSessionFolders,
    isSessionDrop,
    onFolderContextMenu,
    onNew,
    onNewInFolder,
    onToggleCollapsed,
    highlightedSessionId,
    selectedSessionIds,
    linkedSessionUpdateIds,
    onRenameSession,
    onOpenInboxItem,
    onPrefetchSession,
    onPlaceSessionOnPane,
    reminderIds,
    setSessionDrop,
    onArchiveSession,
    onDeleteSession,
    cardActions,
    startedSessions,
    freshStarted,
    now,
  } = runtime;

  const sessionTreeProps = {
    highlightedSessionId,
    selectedSessionIds,
    busySessionIds,
    unseenFinishedIds,
    linkedSessionUpdateIds,
    approvalSessionIds,
    renamingSessionId,
    onRenameSession,
    onCancelRename: () => setRenamingSessionId(null),
    isDropTarget: isSessionDrop,
    inset,
    now,
    remoteProject,
    onOpenInboxItem,
    onPrefetchSession,
    onPlaceSessionOnPane,
    reminderIds,
    onListDropTargetChange: setSessionDrop,
    onArchiveSession,
    onDeleteSession,
    cardActions,
    startedSessions: startedSessions.byParent,
    freshStarted,
  };

  const navList = inset ? (
    <SidebarNavList
      search={
        onSearch ? { active: searchActive, onClick: onSearch } : undefined
      }
      items={[
        onOpenInbox && {
          label: t("shell.sidebar.inbox"),
          icon: Inbox,
          active: inboxActive,
          dot: inboxUnseen,
          onClick: onOpenInbox,
          onOpenContextMenu: (x, y) => {
            headerProjectMenu.close();
            insetInboxTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setInsetInboxMenu({ x, y });
          },
        },
        notesEnabled &&
          onOpenNotes && {
            label: t("shell.sidebar.notes"),
            icon: StickyNote,
            active: notesActive,
            onClick: onOpenNotes,
          },
        onOpenAutomations && {
          label: t("shell.sidebar.automations"),
          icon: Zap,
          active: automationsActive,
          onClick: onOpenAutomations,
        },
      ]}
    />
  ) : null;

  return (
    <>
      {navList}
      {/* The project's Monos, above its folders. */}
      {inset && railMonos && inProject ? (
        <MonoRailSection {...railMonos} project={cwd} />
      ) : null}
      {!cwd || cwd === "~" ? (
        <SidebarNoProject inset={inset} onOpenProject={onOpenProject} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <SidebarSessionsPlaceholder
            pendingFirstLoad={pendingFirstLoad}
            failed={status === "error" && projectSessions.length === 0}
            empty={visibleSessions.length === 0}
            inset={inset}
            sessionsLabel={sessionsLabel}
            narrowedByUser={narrowedByUser}
            searchNarrowed={searchNarrowed}
            remoteProject={remoteProject}
            machineConnected={machineConnected}
          />
          {visibleSessions.length === 0 ? null : (
            <SidebarSessionList
              entries={sessionListEntries}
              inset={inset}
              searchNarrowed={searchNarrowed}
              firstGroupIndex={firstGroupIndex}
              firstLooseSessionIndex={firstLooseSessionIndex}
              groupFollows={groupFollows}
              looseSessionLabels={looseSessionLabels}
              busySessionIds={busySessionIds}
              unseenFinishedIds={unseenFinishedIds}
              approvalSessionIds={approvalSessionIds}
              cwd={cwd}
              sessionMotion={sessionInsertMotion}
              sessionTreeProps={sessionTreeProps}
              sessionsLabel={sessionsLabel}
              sessionsFilterButton={sessionsFilterButton}
              hasMoreSessions={hasMoreSessions}
              loadMoreRef={loadMoreRef}
              visibleFolderIds={visibleFolderIds}
              sortable={folderSortable}
              renamingFolderId={renamingFolderId}
              setRenamingFolderId={setRenamingFolderId}
              sessionFolders={sessionFolders}
              commitSessionFolders={commitSessionFolders}
              isSessionDrop={isSessionDrop}
              onFolderContextMenu={onFolderContextMenu}
              onNew={onNew}
              onNewInFolder={onNewInFolder}
              onToggleCollapsed={onToggleCollapsed}
            />
          )}
        </div>
      )}
    </>
  );
}
