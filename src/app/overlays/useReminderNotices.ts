import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { upsertSession } from "../../features/sessions/data/sessionStore";
import { markLinkedSessionUpdateSeen } from "../../features/inbox/model/linkedSessionSeen";
import type { LinkedWorkItemUpdateCard } from "../../features/inbox/model/linkedWorkItemActivity";
import type { Session } from "../../features/sessions/model/session";
import { rememberProject } from "../../features/projects/model/recents";
import type { RecentProject } from "../../features/projects/model/recents";
import { useSessionReminders } from "../../features/notifications/hooks/useSessionReminders";
import type { Translate } from "../../shared/lib/locale";

type Options = {
  t: Translate;
  sessionsRef: RefObject<Session[]>;
  sessions: readonly Session[];
  ensureOpenSession: (sessionId: string) => Promise<Session | null>;
  onSelectHistorySession: (sessionId: string) => Promise<unknown>;
  closeFilePicker: () => void;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setSidebarTab: (tab: "sessions", cwd?: string) => void;
  setProjectCwd: Dispatch<SetStateAction<string>>;
  setRecents: Dispatch<SetStateAction<RecentProject[]>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setLinkedWorkItemUpdateCard: (
    sessionId: string,
    update: (
      card: LinkedWorkItemUpdateCard | undefined,
    ) => LinkedWorkItemUpdateCard | undefined,
  ) => void;
};

/**
 * Reminder notices and the session they open, plus the linked-update notice
 * that is dismissed when a continued session consumes it.
 */
export function useReminderNotices({
  t,
  sessionsRef,
  sessions,
  ensureOpenSession,
  onSelectHistorySession,
  closeFilePicker,
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  setSettingsOpen,
  setSidebarTab,
  setProjectCwd,
  setRecents,
  setSessions,
  setLinkedWorkItemUpdateCard,
}: Options) {
  const openReminderSession = useCallback(
    async (sessionId: string) => {
      const session = await ensureOpenSession(sessionId);
      if (!session) throw new Error(t("session.unavailable.generic"));
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);
      setSettingsOpen(false);
      closeFilePicker();
      setSidebarTab("sessions", session.cwd);
      setProjectCwd(session.cwd);
      setRecents(rememberProject(session.cwd));
      await onSelectHistorySession(sessionId);
    },
    [
      closeFilePicker,
      ensureOpenSession,
      onSelectHistorySession,
      setAutomationsViewOpen,
      setInboxViewOpen,
      setNotesViewOpen,
      setProjectCwd,
      setRecents,
      setSearchViewOpen,
      setSettingsOpen,
      setSidebarTab,
      t,
    ],
  );

  const ensureReminderSessionsSaved = useCallback(
    async (ids: readonly string[]) => {
      for (const id of ids) {
        const session = sessionsRef.current.find(
          (session) => session.id === id,
        );
        if (session && !(await upsertSession(session))) {
          throw new Error(t("session.reminder.needs_message"));
        }
      }
    },
    [sessionsRef, t],
  );

  const sessionReminders = useSessionReminders(
    openReminderSession,
    ensureReminderSessionsSaved,
    sessions
      .filter((session) => !session.inboxAsk)
      .map((session) => session.id),
  );

  const dismissNoticesForContinuedSession = useCallback(
    (sessionId: string) => {
      void sessionReminders.dismissDue(sessionId);
      const updatedAt = sessionsRef.current.find(
        (session) => session.id === sessionId,
      )?.linkedWorkItemUpdateCard?.updatedAt;
      if (updatedAt == null) return;
      markLinkedSessionUpdateSeen(sessionId, updatedAt);
      setLinkedWorkItemUpdateCard(sessionId, (card) =>
        card?.updatedAt === updatedAt ? undefined : card,
      );
    },
    // The reminder controller rebuilds every render; only its stable method is needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessionReminders.dismissDue, sessionsRef, setLinkedWorkItemUpdateCard],
  );

  const onInboxCardDismiss = useCallback(
    (sessionId: string) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId && session.inboxCard
            ? { ...session, inboxCard: undefined }
            : session,
        ),
      );
    },
    [setSessions],
  );

  const onLinkedWorkItemUpdateCardDismiss = useCallback(
    (sessionId: string) => {
      setLinkedWorkItemUpdateCard(sessionId, () => undefined);
    },
    [setLinkedWorkItemUpdateCard],
  );

  const onNoteCardDismiss = useCallback(
    (sessionId: string) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId && session.noteCard
            ? { ...session, noteCard: undefined }
            : session,
        ),
      );
    },
    [setSessions],
  );

  return {
    sessionReminders,
    dismissNoticesForContinuedSession,
    onInboxCardDismiss,
    onLinkedWorkItemUpdateCardDismiss,
    onNoteCardDismiss,
  };
}
