import { RevealHeight } from "../../shared/ui/RevealHeight";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { LinkedWorkItem } from "../../features/sessions/model/session";
import type { SessionListDropTarget } from "../../features/sessions/model/sessionFolders";
import type { PaneEdge } from "../../features/workspace/model/layout";
import { SessionCard } from "../../features/sessions/ui/SessionCard";
import { SessionRenameRow } from "./SidebarSessionRow";
import type { useSessionCardActions } from "./useSessionCardActions";

type CardActions = ReturnType<typeof useSessionCardActions>;

type RowProps = {
  session: SessionSummary;
  compact?: boolean;
  nested?: boolean;
  startedCount?: number;
  startedOpen?: boolean;
  startedInView?: boolean;
  highlightedSessionId?: string;
  selectedSessionIds: ReadonlySet<string>;
  busySessionIds: ReadonlySet<string>;
  unseenFinishedIds: ReadonlySet<string>;
  linkedSessionUpdateIds: ReadonlySet<string>;
  approvalSessionIds: ReadonlySet<string>;
  renamingSessionId: string | null;
  onRenameSession?: (sessionId: string, title: string) => void;
  onCancelRename: () => void;
  isDropTarget: (kind: "folder" | "session", id: string) => boolean;
  inset: boolean;
  now: number;
  remoteProject: boolean;
  onOpenInboxItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onPrefetchSession?: (sessionId: string) => void;
  onPlaceSessionOnPane?: (
    sessionId: string,
    targetId: string,
    edge: PaneEdge,
  ) => void;
  reminderIds: ReadonlySet<string>;
  onListDropTargetChange: (target: SessionListDropTarget | null) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  onDeleteSession?: (sessionId: string) => void;
  cardActions: CardActions;
};

export type SessionTreeItemProps = RowProps & {
  startedSessions: ReadonlyMap<string, SessionSummary[]>;
  freshStarted: ReadonlySet<string>;
};

/** Shared row props for the session tree, minus each row's own session. */
export type SessionTreeProps = Omit<
  SessionTreeItemProps,
  "session" | "compact" | "nested" | "startedCount" | "startedOpen" | "startedInView"
>;

function SessionRow({
  session,
  compact = false,
  nested = false,
  startedCount = 0,
  startedOpen = false,
  startedInView = false,
  highlightedSessionId,
  selectedSessionIds,
  busySessionIds,
  unseenFinishedIds,
  linkedSessionUpdateIds,
  approvalSessionIds,
  renamingSessionId,
  onRenameSession,
  onCancelRename,
  isDropTarget,
  inset,
  now,
  remoteProject,
  onOpenInboxItem,
  onPrefetchSession,
  onPlaceSessionOnPane,
  reminderIds,
  onListDropTargetChange,
  onArchiveSession,
  onDeleteSession,
  cardActions,
}: RowProps) {
  if (renamingSessionId === session.id && onRenameSession) {
    return (
      <SessionRenameRow
        session={session}
        isActive={session.id === highlightedSessionId}
        needsApproval={approvalSessionIds.has(session.id)}
        onCommit={(title) => {
          onRenameSession(session.id, title);
          onCancelRename();
        }}
        onCancel={onCancelRename}
      />
    );
  }
  return (
    <SessionCard
      session={session}
      isActive={session.id === highlightedSessionId}
      isSelected={selectedSessionIds.has(session.id)}
      busy={busySessionIds.has(session.id)}
      done={unseenFinishedIds.has(session.id)}
      linkedUpdate={linkedSessionUpdateIds.has(session.id)}
      needsApproval={approvalSessionIds.has(session.id)}
      dropTarget={isDropTarget("session", session.id)}
      compact={compact}
      dense={inset}
      nested={nested}
      startedCount={startedCount}
      startedOpen={startedOpen}
      startedInView={startedInView}
      now={now}
      onSelect={cardActions.select}
      onOpenWorkItem={
        onOpenInboxItem && !remoteProject
          ? cardActions.openWorkItem
          : undefined
      }
      onPrefetch={onPrefetchSession ? cardActions.prefetch : undefined}
      onPlaceOnPane={
        onPlaceSessionOnPane ? cardActions.placeOnPane : undefined
      }
      onListDrop={
        reminderIds.has(session.id) ? undefined : cardActions.listDrop
      }
      onListDropTargetChange={onListDropTargetChange}
      onContextMenu={cardActions.contextMenu}
      onArchive={onArchiveSession ? cardActions.archive : undefined}
      onRename={onRenameSession ? cardActions.rename : undefined}
      onDelete={onDeleteSession ? cardActions.delete : undefined}
    />
  );
}

/**
 * A session row, with the sessions it started hanging off a rail below it.
 * Launch rails grow in under their caller; rows already there do not animate.
 */
export function SessionTreeItem({
  session,
  compact = false,
  startedSessions,
  freshStarted,
  highlightedSessionId,
  selectedSessionIds,
  busySessionIds,
  ...rest
}: SessionTreeItemProps) {
  const started = startedSessions.get(session.id);
  if (!started?.length) {
    return (
      <SessionRow
        session={session}
        compact={compact}
        highlightedSessionId={highlightedSessionId}
        selectedSessionIds={selectedSessionIds}
        busySessionIds={busySessionIds}
        {...rest}
      />
    );
  }
  // Open while the thread or one of its sessions is the one in view, chosen
  // or working, as an orchestrator's agents are.
  const inPlay = (id: string) =>
    id === highlightedSessionId ||
    selectedSessionIds.has(id) ||
    busySessionIds.has(id);
  const open =
    inPlay(session.id) || started.some((child) => inPlay(child.id));
  return (
    <>
      <SessionRow
        session={session}
        compact={compact}
        highlightedSessionId={highlightedSessionId}
        selectedSessionIds={selectedSessionIds}
        busySessionIds={busySessionIds}
        startedCount={started.length}
        startedOpen={open}
        startedInView={started.some(
          (child) =>
            child.id === highlightedSessionId ||
            selectedSessionIds.has(child.id),
        )}
        {...rest}
      />
      {/* The rail drops from under the row's mark, as an orchestrator's
          agents do. New launches grow in under it; the whole rail does
          when it is the first. */}
      <RevealHeight
        className="ml-2.5"
        data-started-sessions={session.id}
        open={open}
        animateIn={started.every((child) => freshStarted.has(child.id))}
      >
        <div className="pt-1">
          {started.map((child) => (
            <RevealHeight
              key={child.id}
              className="zen-phase-step orchestration-tree-step"
              animateIn={
                freshStarted.has(child.id) &&
                !started.every((other) => freshStarted.has(other.id))
              }
            >
              <SessionRow
                session={child}
                compact={compact}
                nested
                highlightedSessionId={highlightedSessionId}
                selectedSessionIds={selectedSessionIds}
                busySessionIds={busySessionIds}
                {...rest}
              />
            </RevealHeight>
          ))}
        </div>
      </RevealHeight>
    </>
  );
}
