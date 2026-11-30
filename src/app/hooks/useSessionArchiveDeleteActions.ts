import { useCallback, type MutableRefObject } from "react";
import { confirmAction } from "../../shared/lib/dialogs";
import { findMono, monoLook, removeMono } from "../../features/monos/model/mono";
import { archiveFocusedSession } from "../../features/sessions/model/archiveShortcut";
import { leafIds, type WorkspaceTab } from "../../features/workspace/model/layout";
import type { Session } from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { trNow } from "../model/localeNow";

type Options = {
  sessionsRef: MutableRefObject<Session[]>;
  tabsRef: MutableRefObject<WorkspaceTab[]>;
  activeTabIdRef: MutableRefObject<string>;
  projectTerminalFocusedRef: MutableRefObject<boolean>;
  monoViewIdRef: MutableRefObject<string | null>;
  searchViewOpenRef: MutableRefObject<boolean>;
  inboxViewOpenRef: MutableRefObject<boolean>;
  notesViewOpenRef: MutableRefObject<boolean>;
  automationsViewOpenRef: MutableRefObject<boolean>;
  settingsOpenRef: MutableRefObject<boolean>;
  filePickerOpenRef: MutableRefObject<boolean>;
  whatsNewVersionRef: MutableRefObject<string | null>;
  lastMonoIdRef: MutableRefObject<string | undefined>;
  history: SessionSummary[];
  onArchiveHistorySession: (id: string, archived: boolean) => Promise<boolean>;
  onRemoveHistorySession: (id: string, mode: "delete" | "archive", force?: boolean) => Promise<boolean>;
  openSessionDeleteDialog: (id: string) => Promise<boolean>;
  closeMonoView: () => void;
};

/** Archive and delete selections, including the focused-session shortcut. */
export function useSessionArchiveDeleteActions({
  sessionsRef,
  tabsRef,
  activeTabIdRef,
  projectTerminalFocusedRef,
  monoViewIdRef,
  searchViewOpenRef,
  inboxViewOpenRef,
  notesViewOpenRef,
  automationsViewOpenRef,
  settingsOpenRef,
  filePickerOpenRef,
  whatsNewVersionRef,
  lastMonoIdRef,
  history,
  onArchiveHistorySession,
  onRemoveHistorySession,
  openSessionDeleteDialog,
  closeMonoView,
}: Options) {
  const onArchiveFocusedSession = useCallback(
    (event: KeyboardEvent) => {
      archiveFocusedSession(
        event,
        {
          activeTabId: activeTabIdRef.current,
          tabs: tabsRef.current,
          sessions: sessionsRef.current,
          projectTerminalFocused: projectTerminalFocusedRef.current,
          surfaceOpen: Boolean(
            monoViewIdRef.current ||
            searchViewOpenRef.current ||
            inboxViewOpenRef.current ||
            notesViewOpenRef.current ||
            automationsViewOpenRef.current ||
            settingsOpenRef.current ||
            filePickerOpenRef.current ||
            whatsNewVersionRef.current,
          ),
        },
        (sessionId) => {
          void onArchiveHistorySession(sessionId, true);
        },
      );
    },
    [
      activeTabIdRef,
      automationsViewOpenRef,
      filePickerOpenRef,
      inboxViewOpenRef,
      monoViewIdRef,
      notesViewOpenRef,
      onArchiveHistorySession,
      projectTerminalFocusedRef,
      searchViewOpenRef,
      sessionsRef,
      settingsOpenRef,
      tabsRef,
      whatsNewVersionRef,
    ],
  );

  const onArchiveHistorySessions = useCallback(
    async (sessionIds: readonly string[], archived: boolean) => {
      for (const sessionId of sessionIds) {
        if (!(await onArchiveHistorySession(sessionId, archived))) break;
      }
    },
    [onArchiveHistorySession],
  );

  const onDeleteWorktreeSessions = useCallback(
    async (sessionIds: readonly string[]): Promise<boolean> => {
      for (const sessionId of sessionIds) {
        if (!(await onRemoveHistorySession(sessionId, "delete", true))) {
          return false;
        }
      }
      return true;
    },
    [onRemoveHistorySession],
  );

  const onDeleteHistorySession = useCallback(
    (sessionId: string) => openSessionDeleteDialog(sessionId),
    [openSessionDeleteDialog],
  );

  /** Deletes the Mono's conversation, then the Mono. Its files stay on disk. */
  const onDeleteMono = useCallback(
    async (monoId: string) => {
      const mono = findMono(monoId);
      if (!mono) return;
      const { name } = monoLook(mono);
      const confirmed = await confirmAction(
        trNow("app.mono.delete_confirm", { name }),
        {
          title: trNow("app.mono.delete_title", { name }),
          kind: "warning",
          okLabel: trNow("menu.file.delete"),
          cancelLabel: trNow("settings.common.cancel"),
        },
      );
      if (!confirmed) return;
      if (mono.sessionId) {
        if (monoViewIdRef.current === mono.sessionId) closeMonoView();
        if (
          sessionsRef.current.some(
            (session) => session.id === mono.sessionId,
          ) ||
          history.some((entry) => entry.id === mono.sessionId)
        ) {
          const removed = await onRemoveHistorySession(
            mono.sessionId,
            "delete",
            true,
          );
          if (!removed) return;
        }
      }
      removeMono(monoId);
      if (lastMonoIdRef.current === monoId) lastMonoIdRef.current = undefined;
    },
    [closeMonoView, history, lastMonoIdRef, monoViewIdRef, onRemoveHistorySession, sessionsRef],
  );

  const onDeleteHistorySessions = useCallback(
    async (sessionIds: readonly string[]) => {
      if (sessionIds.length === 0) return;
      if (
        !(await confirmAction(
          trNow("app.history.delete_selected", {
            count: sessionIds.length,
          }),
          {
            title: trNow("app.history.delete_title"),
            kind: "warning",
            okLabel: trNow("menu.file.delete"),
            cancelLabel: trNow("settings.common.cancel"),
          },
        ))
      )
        return;
      for (const sessionId of sessionIds) {
        if (!(await onRemoveHistorySession(sessionId, "delete", true))) break;
      }
    },
    [onRemoveHistorySession],
  );

  const sessionIdsInTitleTab = useCallback((tabId: string): string[] => {
    const tab = tabsRef.current.find((entry) => entry.id === tabId);
    if (!tab) return [];
    const openSessionIds = new Set(
      sessionsRef.current.map((session) => session.id),
    );
    return leafIds(tab.layout).filter((id) => openSessionIds.has(id));
  }, [sessionsRef, tabsRef]);

  const onArchiveTitleTab = useCallback(
    (tabId: string) => {
      const sessionIds = sessionIdsInTitleTab(tabId);
      void onArchiveHistorySessions(sessionIds, true);
    },
    [onArchiveHistorySessions, sessionIdsInTitleTab],
  );

  const onDeleteTitleTab = useCallback(
    (tabId: string) => {
      const sessionIds = sessionIdsInTitleTab(tabId);
      if (sessionIds.length === 1) {
        void onDeleteHistorySession(sessionIds[0]);
      } else if (sessionIds.length > 1) {
        void onDeleteHistorySessions(sessionIds);
      }
    },
    [onDeleteHistorySession, onDeleteHistorySessions, sessionIdsInTitleTab],
  );

  return {
    onArchiveFocusedSession,
    onArchiveHistorySessions,
    onDeleteWorktreeSessions,
    onDeleteHistorySession,
    onDeleteMono,
    onDeleteHistorySessions,
    onArchiveTitleTab,
    onDeleteTitleTab,
  };
}
