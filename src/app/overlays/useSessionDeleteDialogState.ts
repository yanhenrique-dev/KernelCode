import { useCallback, type RefObject } from "react";

import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { Session } from "../../features/sessions/model/session";
import { useSessionDeleteDialog } from "../hooks/useSessionDeleteDialog";

type Options = {
  sessionsRef: RefObject<Session[]>;
  history: readonly SessionSummary[];
  sidebarCwd: string;
  removingSessionIds: RefObject<Set<string>>;
  switchingWorktrees: RefObject<Map<string, string>>;
};

/**
 * The delete confirmation dialog's state and its in-flight guard. Presentation
 * lives in `WorkspaceOverlayLayer`; the transaction reads the same handle.
 */
export function useSessionDeleteDialogState({
  sessionsRef,
  history,
  sidebarCwd,
  removingSessionIds,
  switchingWorktrees,
}: Options) {
  const sessionDeleteBlocked = useCallback(
    (sessionId: string) =>
      removingSessionIds.current.has(sessionId) ||
      switchingWorktrees.current.has(sessionId),
    [removingSessionIds, switchingWorktrees],
  );

  return useSessionDeleteDialog({
    sessionsRef,
    history,
    sidebarCwd,
    isBlocked: sessionDeleteBlocked,
  });
}
