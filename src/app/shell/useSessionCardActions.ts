import { useMemo, useRef, type MouseEvent as ReactMouseEvent } from "react";

import type { LinkedWorkItem } from "../../features/sessions/model/session";
import type { SessionListDropTarget } from "../../features/sessions/model/sessionFolders";
import type { PaneEdge } from "../../features/workspace/model/layout";

type SelectionEvent = {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
};

type Options = {
  onSessionCardSelect: (sessionId: string, event: SelectionEvent) => void;
  onOpenInboxItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onPrefetchSession?: (sessionId: string) => void;
  onPlaceSessionOnPane?: (
    sessionId: string,
    targetId: string,
    edge: PaneEdge,
  ) => void;
  onSessionListDrop: (draggedId: string, target: SessionListDropTarget) => void;
  onSessionContextMenu: (
    sessionId: string,
    event: ReactMouseEvent<HTMLDivElement>,
  ) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => void;
  setRenamingSessionId: (sessionId: string | null) => void;
  onDeleteSession?: (sessionId: string) => void;
};

/**
 * Card handlers behind one stable object, so a sidebar render no longer
 * re-renders every memoized session card. Each action reads the latest
 * callback from the ref.
 */
export function useSessionCardActions(options: Options) {
  const handlers = useRef(options);
  handlers.current = options;

  return useMemo(
    () => ({
      select: (
        sessionId: string,
        event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
      ) => handlers.current.onSessionCardSelect(sessionId, event),
      openWorkItem: (item: LinkedWorkItem, sessionId: string) =>
        handlers.current.onOpenInboxItem?.(item, sessionId),
      prefetch: (sessionId: string) =>
        handlers.current.onPrefetchSession?.(sessionId),
      placeOnPane: (sessionId: string, targetId: string, edge: PaneEdge) =>
        handlers.current.onPlaceSessionOnPane?.(sessionId, targetId, edge),
      listDrop: (draggedId: string, target: SessionListDropTarget) =>
        handlers.current.onSessionListDrop(draggedId, target),
      contextMenu: (sessionId: string, e: ReactMouseEvent<HTMLDivElement>) =>
        handlers.current.onSessionContextMenu(sessionId, e),
      archive: (sessionId: string, archived: boolean) =>
        handlers.current.onArchiveSession?.(sessionId, archived),
      rename: (sessionId: string) =>
        handlers.current.setRenamingSessionId(sessionId),
      delete: (sessionId: string) =>
        handlers.current.onDeleteSession?.(sessionId),
    }),
    [],
  );
}
