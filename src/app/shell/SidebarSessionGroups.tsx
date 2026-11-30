import { Fragment, type MouseEvent as ReactMouseEvent, type RefObject } from "react";

import type {
  SessionFolder,
  SessionListEntry,
} from "../../features/sessions/model/sessionFolders";
import {
  folderShellFill,
  renameFolder,
  setFolderCollapsed,
} from "../../features/sessions/model/sessionFolders";
import { Clock, Pin, Plus } from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { FolderRenameRow, FolderRow } from "./SidebarFolders";
import { SidebarSectionLabel } from "./SidebarNavigation";
import {
  SessionListItem,
  type SessionInsertMotion,
} from "./SidebarSessionRow";
import { SessionTreeItem, type SessionTreeProps } from "./SessionTreeItem";
import type { useSortable } from "../../shared/hooks/useSortable";

const REMINDERS_COLOR = "#f59e0b";

/** Aggregate the row marks once instead of scanning the group three times. */
function sessionGroupFlags(
  sessions: readonly { id: string }[],
  busySessionIds: ReadonlySet<string>,
  unseenFinishedIds: ReadonlySet<string>,
  approvalSessionIds: ReadonlySet<string>,
) {
  let busy = false;
  let done = false;
  let needsApproval = false;
  for (const session of sessions) {
    busy ||= busySessionIds.has(session.id);
    done ||= unseenFinishedIds.has(session.id);
    needsApproval ||= approvalSessionIds.has(session.id);
  }
  return { busy, done, needsApproval };
}

type PinnedEntry = Extract<
  SessionListEntry,
  { kind: "pinned" } | { kind: "reminders" }
>;
type FolderEntry = Extract<SessionListEntry, { kind: "folder" }>;

type CommonProps = {
  inset: boolean;
  searchNarrowed: boolean;
  index: number;
  firstGroupIndex: number;
  groupFollows: (index: number) => boolean;
  busySessionIds: ReadonlySet<string>;
  unseenFinishedIds: ReadonlySet<string>;
  approvalSessionIds: ReadonlySet<string>;
  cwd: string;
  sessionMotion: RefObject<SessionInsertMotion>;
  sessionTreeProps: SessionTreeProps;
};

type PinnedProps = CommonProps & {
  entry: PinnedEntry;
  onToggleCollapsed: (reminders: boolean, collapsed: boolean) => void;
};

/** A pinned-sessions or reminders group above the folders. */
export function SidebarSessionGroup({
  entry,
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
  onToggleCollapsed,
}: PinnedProps) {
  const { t } = useLocale();
  const isReminders = entry.kind === "reminders";
  const expanded = searchNarrowed || !entry.collapsed;
  const flags = sessionGroupFlags(
    entry.sessions,
    busySessionIds,
    unseenFinishedIds,
    approvalSessionIds,
  );
  const groupItem = (
    <li
      data-pinned-sessions={isReminders ? undefined : ""}
      data-reminder-sessions={isReminders ? "" : undefined}
      className={`relative ${
        inset
          ? groupFollows(index)
            ? "mb-0.5"
            : "mb-3"
          : "mb-2.5"
      }`}
    >
      <div
        className={
          inset ? "" : "overflow-hidden rounded-lg bg-content/5"
        }
      >
        <FolderRow
          folder={
            isReminders
              ? {
                  name: t("shell.sidebar.reminders"),
                  customColor: REMINDERS_COLOR,
                }
              : { name: t("shell.sidebar.pinned") }
          }
          sessions={entry.sessions}
          expanded={expanded}
          dense={inset}
          dropTarget={false}
          busy={flags.busy}
          done={flags.done}
          needsApproval={flags.needsApproval}
          groupIcon={
            isReminders ? (
              <Clock className="size-4" strokeWidth={1.75} />
            ) : (
              <Pin className="size-4 text-content" strokeWidth={1.75} />
            )
          }
          onToggle={() => {
            if (searchNarrowed) return;
            onToggleCollapsed(isReminders, !entry.collapsed);
          }}
        />
        {expanded ? (
          <ul
            className={`flex flex-col ${inset ? "gap-px pt-px" : "gap-1 p-1"}`}
          >
            {entry.sessions.map((session) => (
              <SessionListItem
                key={session.id}
                session={session}
                cwd={cwd}
                motion={sessionMotion}
              >
                <SessionTreeItem session={session} compact {...sessionTreeProps} />
              </SessionListItem>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
  return inset && index === firstGroupIndex ? (
    <Fragment>
      <li className="list-none">
        <SidebarSectionLabel label={t("shell.sidebar.folders")} />
      </li>
      {groupItem}
    </Fragment>
  ) : (
    groupItem
  );
}

type FolderProps = CommonProps & {
  entry: FolderEntry;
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
};

/** One session folder, its rows and its add-session action. */
export function SidebarFolderGroup({
  entry,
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
}: FolderProps) {
  const { t } = useLocale();
  const expanded = searchNarrowed || !entry.folder.collapsed;
  const flags = sessionGroupFlags(
    entry.sessions,
    busySessionIds,
    unseenFinishedIds,
    approvalSessionIds,
  );
  const shellFill = folderShellFill(
    entry.folder.colorIndex,
    entry.folder.customColor,
  );
  const folderIndex = visibleFolderIds.indexOf(entry.folder.id);
  const draggingFolder = sortable.draggingId === entry.folder.id;
  const showFolderDropStart =
    sortable.draggingId &&
    sortable.toIndex === folderIndex &&
    sortable.fromIndex !== null &&
    sortable.toIndex < sortable.fromIndex;
  const showFolderDropEnd =
    sortable.draggingId &&
    sortable.toIndex === folderIndex &&
    sortable.fromIndex !== null &&
    sortable.toIndex > sortable.fromIndex;
  const folderItem = (
    <li
      ref={(element) => sortable.setItemRef(entry.folder.id, element)}
      data-session-folder={entry.folder.id}
      className={`relative ${
        inset
          ? groupFollows(index)
            ? "mb-0.5"
            : "mb-3"
          : "mb-2.5"
      } ${draggingFolder ? "opacity-40" : ""}`}
    >
      {showFolderDropStart ? (
        <div className="pointer-events-none absolute inset-x-1 top-0 z-20 h-0.5 rounded-full bg-accent" />
      ) : null}
      {showFolderDropEnd ? (
        <div className="pointer-events-none absolute inset-x-1 bottom-0 z-20 h-0.5 rounded-full bg-accent" />
      ) : null}
      <div
        className={
          inset
            ? ""
            : `overflow-hidden rounded-lg ${shellFill ? "" : "bg-content/5"}`
        }
        style={shellFill && !inset ? { background: shellFill } : undefined}
      >
        {renamingFolderId === entry.folder.id ? (
          <FolderRenameRow
            folder={entry.folder}
            memberCount={entry.sessions.length}
            dropTarget={isSessionDrop("folder", entry.folder.id)}
            onCommit={(name) => {
              commitSessionFolders(
                renameFolder(sessionFolders, entry.folder.id, name),
              );
              setRenamingFolderId(null);
            }}
            onCancel={() => setRenamingFolderId(null)}
          />
        ) : (
          <FolderRow
            folder={entry.folder}
            sessions={entry.sessions}
            expanded={expanded}
            dense={inset}
            dropTarget={isSessionDrop("folder", entry.folder.id)}
            busy={flags.busy}
            done={flags.done}
            needsApproval={flags.needsApproval}
            onPointerDown={(event) =>
              sortable.onItemPointerDown(entry.folder.id, event)
            }
            onToggle={() => {
              if (sortable.consumeClick()) return;
              if (searchNarrowed) return;
              commitSessionFolders(
                setFolderCollapsed(
                  sessionFolders,
                  entry.folder.id,
                  !entry.folder.collapsed,
                ),
              );
            }}
            onContextMenu={(event) =>
              onFolderContextMenu(entry.folder.id, event)
            }
            onRename={() => setRenamingFolderId(entry.folder.id)}
          />
        )}
        {expanded ? (
          <>
            <ul
              className={`flex flex-col ${inset ? "gap-px pt-px" : "gap-1 p-1"}`}
            >
              {entry.sessions.map((session) => (
                <SessionListItem
                  key={session.id}
                  session={session}
                  cwd={cwd}
                  motion={sessionMotion}
                >
                  <SessionTreeItem
                    session={session}
                    compact
                    {...sessionTreeProps}
                  />
                </SessionListItem>
              ))}
            </ul>
            {onNew ? (
              <div
                className={
                  inset ? "pt-px" : "border-t border-stroke p-1"
                }
              >
                <button
                  type="button"
                  data-no-drag
                  data-tauri-drag-region="false"
                  title={t("shell.sidebar.new_session")}
                  aria-label={t("shell.sidebar.new_session")}
                  onClick={() => onNewInFolder(entry.folder.id)}
                  className="relative flex w-full items-center gap-1 rounded-md border border-transparent px-2.5 py-1.5 text-left text-content/45 hover:bg-content/10 hover:text-content"
                >
                  <Plus className="size-3 shrink-0" strokeWidth={1.75} />
                  <span className="text-[13px] font-semibold leading-snug">
                    {t("shell.sidebar.new_session")}
                  </span>
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </li>
  );
  // The inset list groups its folders under one label.
  return inset && index === firstGroupIndex ? (
    <Fragment>
      <li className="list-none">
        <SidebarSectionLabel label={t("shell.sidebar.folders")} />
      </li>
      {folderItem}
    </Fragment>
  ) : (
    folderItem
  );
}
