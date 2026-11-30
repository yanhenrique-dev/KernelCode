import { Fragment, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from "react";

import type {
  SessionFolder,
  SessionListEntry,
} from "../../features/sessions/model/sessionFolders";
import type { useSortable } from "../../shared/hooks/useSortable";
import { SidebarSectionLabel } from "./SidebarNavigation";
import {
  SidebarFolderGroup,
  SidebarSessionGroup,
} from "./SidebarSessionGroups";
import {
  SessionListItem,
  type SessionInsertMotion,
} from "./SidebarSessionRow";
import { SessionTreeItem, type SessionTreeProps } from "./SessionTreeItem";

type Props = {
  entries: readonly SessionListEntry[];
  inset: boolean;
  searchNarrowed: boolean;
  firstGroupIndex: number;
  firstLooseSessionIndex: number;
  groupFollows: (index: number) => boolean;
  looseSessionLabels: ReadonlyMap<number, string>;
  busySessionIds: ReadonlySet<string>;
  unseenFinishedIds: ReadonlySet<string>;
  approvalSessionIds: ReadonlySet<string>;
  cwd: string;
  sessionMotion: RefObject<SessionInsertMotion>;
  sessionTreeProps: SessionTreeProps;
  sessionsLabel: ReactNode;
  sessionsFilterButton: ReactNode;
  hasMoreSessions: boolean;
  loadMoreRef: RefObject<HTMLLIElement | null>;
  visibleFolderIds: readonly string[];
  sortable: ReturnType<typeof useSortable>;
  renamingFolderId: string | null;
  setRenamingFolderId: (id: string | null) => void;
  sessionFolders: SessionFolder[];
  commitSessionFolders: (next: SessionFolder[]) => void;
  isSessionDrop: (kind: "folder" | "session", id: string) => boolean;
  onFolderContextMenu: (
    folderId: string,
    event: ReactMouseEvent<HTMLButtonElement>,
  ) => void;
  onNew?: () => void;
  onNewInFolder: (folderId: string) => void;
  onToggleCollapsed: (reminders: boolean, collapsed: boolean) => void;
};

/** The session list: pinned/reminder groups, folders and loose rows with their date labels. */
export function SidebarSessionList({
  entries,
  inset,
  searchNarrowed,
  firstGroupIndex,
  firstLooseSessionIndex,
  groupFollows,
  looseSessionLabels,
  busySessionIds,
  unseenFinishedIds,
  approvalSessionIds,
  cwd,
  sessionMotion,
  sessionTreeProps,
  sessionsLabel,
  sessionsFilterButton,
  hasMoreSessions,
  loadMoreRef,
  visibleFolderIds,
  sortable,
  renamingFolderId,
  setRenamingFolderId,
  sessionFolders,
  commitSessionFolders,
  isSessionDrop,
  onFolderContextMenu,
  onNew,
  onNewInFolder,
  onToggleCollapsed,
}: Props) {
  return (
    <ul
      data-session-list
      className={`flex flex-col pb-10 ${
        inset ? "gap-1 px-2 pt-1" : "gap-1 p-1.5"
      }`}
    >
      {entries.map((entry, index) => {
        const common = {
          inset,
          searchNarrowed,
          index,
          firstGroupIndex,
          groupFollows,
          busySessionIds,
          unseenFinishedIds,
          approvalSessionIds,
          cwd,
          sessionMotion,
          sessionTreeProps,
        };
        if (entry.kind === "pinned" || entry.kind === "reminders") {
          return (
            <SidebarSessionGroup
              key={`${entry.kind}-sessions`}
              entry={entry}
              {...common}
              onToggleCollapsed={onToggleCollapsed}
            />
          );
        }
        if (entry.kind === "folder") {
          return (
            <SidebarFolderGroup
              key={entry.folder.id}
              entry={entry}
              {...common}
              visibleFolderIds={visibleFolderIds}
              sortable={sortable}
              renamingFolderId={renamingFolderId}
              setRenamingFolderId={setRenamingFolderId}
              sessionFolders={sessionFolders}
              commitSessionFolders={commitSessionFolders}
              isSessionDrop={isSessionDrop}
              onFolderContextMenu={onFolderContextMenu}
              onNew={onNew}
              onNewInFolder={onNewInFolder}
            />
          );
        }
        const item = (
          <SessionListItem
            key={entry.session.id}
            session={entry.session}
            cwd={cwd}
            motion={sessionMotion}
          >
            <SessionTreeItem session={entry.session} {...sessionTreeProps} />
          </SessionListItem>
        );
        const ageLabel = looseSessionLabels.get(index);
        return ageLabel ? (
          <Fragment key={entry.session.id}>
            <li
              className={`list-none ${
                index === firstLooseSessionIndex ? "" : "mt-3"
              }`}
            >
              <SidebarSectionLabel label={ageLabel}>
                {index === firstLooseSessionIndex
                  ? sessionsFilterButton
                  : null}
              </SidebarSectionLabel>
            </li>
            {item}
          </Fragment>
        ) : (
          item
        );
      })}
      {sessionsLabel && firstLooseSessionIndex < 0 ? (
        <li className="list-none">{sessionsLabel}</li>
      ) : null}
      {hasMoreSessions ? (
        <li ref={loadMoreRef} aria-hidden className="h-px list-none" />
      ) : null}
    </ul>
  );
}
