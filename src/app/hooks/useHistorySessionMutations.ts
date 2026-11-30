import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { message } from "../../platform/tauri/dialogs";
import {
  mergeProjectHistorySummary,
  summaryFromSession,
} from "../../features/sessions/data/sessionHistory";
import {
  setSessionLinkedWorkItem,
  setSessionPinned,
  shouldPersistSession,
  upsertSession,
  type SessionSummary,
} from "../../features/sessions/data/sessionStore";
import type {
  LinkedWorkItem,
  Session,
} from "../../features/sessions/model/session";
import { useLocale } from "../../shared/lib/locale";

/**
 * History rows the sidebar edits directly: pinning and linking a GitHub work
 * item. Both update the open session, the saved summary and the stored
 * listing in the same turn, so the sidebar never shows a stale row.
 */
export function useHistorySessionMutations({
  sessionsRef,
  setSessions,
  history,
  setHistory,
  setStoredLinkedSessions,
  invalidateLoadedSession,
  dismissLinkedWorkItemPanel,
  refreshSidebar,
}: {
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  history: readonly SessionSummary[];
  setHistory: Dispatch<SetStateAction<SessionSummary[]>>;
  setStoredLinkedSessions: Dispatch<SetStateAction<SessionSummary[]>>;
  invalidateLoadedSession: (sessionId: string) => void;
  dismissLinkedWorkItemPanel: (sessionId: string) => void;
  refreshSidebar: () => void;
}) {
  const { t } = useLocale();

  const onPinHistorySession = useCallback(
    async (sessionId: string, pinned: boolean) => {
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (open && shouldPersistSession(open)) {
        await upsertSession(open).catch(() => undefined);
      }
      await setSessionPinned(sessionId, pinned).catch(() => undefined);
      setHistory((current) => {
        const existing = current.find((entry) => entry.id === sessionId);
        if (existing) {
          return mergeProjectHistorySummary(current, { ...existing, pinned });
        }
        if (!open) return current;
        return mergeProjectHistorySummary(current, {
          ...summaryFromSession(open),
          pinned,
        });
      });
    },
    [sessionsRef, setHistory],
  );

  const onPinHistorySessions = useCallback(
    async (sessionIds: readonly string[], pinned: boolean) => {
      await Promise.all(
        sessionIds.map((sessionId) => onPinHistorySession(sessionId, pinned)),
      );
    },
    [onPinHistorySession],
  );

  const onSetHistorySessionLinkedWorkItem = useCallback(
    (sessionId: string, linkedWorkItem: LinkedWorkItem | undefined) => {
      const previousLinkedWorkItem =
        sessionsRef.current.find((session) => session.id === sessionId)
          ?.linkedWorkItem ??
        history.find((session) => session.id === sessionId)?.linkedWorkItem;
      invalidateLoadedSession(sessionId);

      const nextSessions = sessionsRef.current.map((session) =>
        session.id === sessionId ? { ...session, linkedWorkItem } : session,
      );
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);
      setHistory((current) =>
        current.map((session) =>
          session.id === sessionId ? { ...session, linkedWorkItem } : session,
        ),
      );
      setStoredLinkedSessions((current) =>
        linkedWorkItem
          ? current.map((session) =>
              session.id === sessionId
                ? { ...session, linkedWorkItem }
                : session,
            )
          : current.filter((session) => session.id !== sessionId),
      );
      dismissLinkedWorkItemPanel(sessionId);

      void setSessionLinkedWorkItem(sessionId, linkedWorkItem).catch(
        (error) => {
          // The write lost the race with another edit: put the previous link
          // back everywhere instead of leaving the sidebar out of sync.
          const rolledBackSessions = sessionsRef.current.map((session) =>
            session.id === sessionId &&
            session.linkedWorkItem === linkedWorkItem
              ? { ...session, linkedWorkItem: previousLinkedWorkItem }
              : session,
          );
          sessionsRef.current = rolledBackSessions;
          setSessions(rolledBackSessions);
          setHistory((current) =>
            current.map((session) =>
              session.id === sessionId &&
              session.linkedWorkItem === linkedWorkItem
                ? { ...session, linkedWorkItem: previousLinkedWorkItem }
                : session,
            ),
          );
          setStoredLinkedSessions((current) =>
            previousLinkedWorkItem
              ? current.map((session) =>
                  session.id === sessionId
                    ? {
                        ...session,
                        linkedWorkItem: previousLinkedWorkItem,
                      }
                    : session,
                )
              : current.filter((session) => session.id !== sessionId),
          );
          refreshSidebar();
          void message(
            `${t("session.github_link.failed")}\n\n${String(error)}`,
            { title: "KernelCode", kind: "error" },
          );
        },
      );
    },
    [
      dismissLinkedWorkItemPanel,
      history,
      invalidateLoadedSession,
      refreshSidebar,
      sessionsRef,
      setHistory,
      setSessions,
      setStoredLinkedSessions,
      t,
    ],
  );

  return {
    onPinHistorySession,
    onPinHistorySessions,
    onSetHistorySessionLinkedWorkItem,
  };
}
