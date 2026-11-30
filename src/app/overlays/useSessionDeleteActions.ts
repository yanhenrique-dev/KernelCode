import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { SessionDeleteChoice } from "../../features/sessions/ui/DeleteSessionDialog";
import {
  setSessionArchived,
  type SessionSummary,
} from "../../features/sessions/data/sessionStore";
import type { Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { providerDeleteFailure } from "../../integrations/harness";
import { message } from "../../platform/tauri/dialogs";
import { useSessionArchiveDeleteActions } from "../hooks/useSessionArchiveDeleteActions";
import type { SessionDeleteDialog } from "../hooks/useSessionDeleteDialog";
import { trNow } from "../model/localeNow";
import type { Translate } from "../../shared/lib/locale";

type Options = {
  sessionDeleteDialog: SessionDeleteDialog | undefined;
  setSessionDeleteDialog: Dispatch<
    SetStateAction<SessionDeleteDialog | undefined>
  >;
  settleSessionDeleteDialog: (deleted: boolean) => void;
  onRemoveHistorySession: (
    sessionId: string,
    mode: "delete" | "archive",
    skipDeleteConfirm?: boolean,
    origin?: "ui" | "cli",
    surfaceProviderErrors?: boolean,
  ) => Promise<boolean>;
  onRemoveWorktree: (
    cwd: string,
    path: string,
    force: boolean,
    keepSessions?: boolean,
  ) => Promise<void>;
  archiveProviderSessionQuietly: (
    sessionId: string,
    archived: boolean,
  ) => Promise<void>;
  openSessionDeleteDialog: (sessionId: string) => Promise<boolean>;
  removingSessionIds: RefObject<Set<string>>;
  sessionsRef: RefObject<Session[]>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  projectTerminalFocusedRef: RefObject<boolean>;
  monoViewIdRef: RefObject<string | null>;
  searchViewOpenRef: RefObject<boolean>;
  inboxViewOpenRef: RefObject<boolean>;
  notesViewOpenRef: RefObject<boolean>;
  automationsViewOpenRef: RefObject<boolean>;
  settingsOpenRef: RefObject<boolean>;
  filePickerOpenRef: RefObject<boolean>;
  whatsNewVersionRef: RefObject<string | null>;
  lastMonoIdRef: RefObject<string | undefined>;
  history: SessionSummary[];
  setHistory: Dispatch<SetStateAction<SessionSummary[]>>;
  closeMonoView: () => void;
  t: Translate;
};

/**
 * Confirms the delete dialog, archives/restores sessions and exposes the
 * archive/delete selections used by the sidebar and title tabs.
 */
export function useSessionDeleteActions({
  sessionDeleteDialog,
  setSessionDeleteDialog,
  settleSessionDeleteDialog,
  onRemoveHistorySession,
  onRemoveWorktree,
  archiveProviderSessionQuietly,
  openSessionDeleteDialog,
  removingSessionIds,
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
  setHistory,
  closeMonoView,
  t,
}: Options) {
  const confirmSessionDelete = useCallback(
    async (choice: SessionDeleteChoice): Promise<void> => {
      if (!sessionDeleteDialog || sessionDeleteDialog.busy) return;
      const target = sessionDeleteDialog;
      setSessionDeleteDialog({ ...target, busy: true, error: null });
      try {
        const removed = await onRemoveHistorySession(
          target.sessionId,
          "delete",
          true,
          "ui",
          true,
        );
        if (removed && choice.deleteWorktree && target.unusedWorktree) {
          try {
            await onRemoveWorktree(target.cwd, target.unusedWorktree, false);
          } catch (error) {
            void message(
              trNow("app.worktree_kept_after_delete", {
                detail: String(error),
              }),
              { title: "KernelCode", kind: "warning" },
            );
          }
        }
        settleSessionDeleteDialog(removed);
      } catch (error) {
        // Nothing was deleted: keep the dialog (and the retry) available.
        setSessionDeleteDialog({
          ...target,
          busy: false,
          error: providerDeleteFailure(error),
        });
      }
    },
    [
      onRemoveHistorySession,
      onRemoveWorktree,
      sessionDeleteDialog,
      setSessionDeleteDialog,
      settleSessionDeleteDialog,
    ],
  );

  const onArchiveHistorySession = useCallback(
    async (sessionId: string, archived: boolean) => {
      if (archived) {
        const removed = await onRemoveHistorySession(sessionId, "archive");
        if (removed) await archiveProviderSessionQuietly(sessionId, true);
        return removed;
      }
      if (removingSessionIds.current.has(sessionId)) return false;
      try {
        await setSessionArchived(sessionId, false);
        setHistory((current) =>
          current.map((entry) =>
            entry.id === sessionId ? { ...entry, archived: false } : entry,
          ),
        );
        await archiveProviderSessionQuietly(sessionId, false);
        return true;
      } catch (error) {
        void message(`${t("session.unarchive.failed")}\n\n${String(error)}`, {
          title: "KernelCode",
          kind: "error",
        });
        return false;
      }
    },
    [
      archiveProviderSessionQuietly,
      onRemoveHistorySession,
      removingSessionIds,
      setHistory,
      t,
    ],
  );

  const archiveDeleteActions = useSessionArchiveDeleteActions({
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
  });

  return {
    confirmSessionDelete,
    onArchiveHistorySession,
    ...archiveDeleteActions,
  };
}
