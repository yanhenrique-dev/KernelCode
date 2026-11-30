import { useCallback, useRef, type RefObject } from "react";
import { message } from "../../platform/tauri/dialogs";
import {
  createSessionRemover,
  type SessionRemovalMode,
  type Workspace,
  type WorkspaceChange,
} from "../../features/sessions/model/sessionRemoval";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { Session } from "../../features/sessions/model/session";
import { clearComposerDraft } from "../../features/sessions/model/draftCache";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import type { WorkspaceTabCloseScope } from "../../features/workspace/model/workspaceTabGroups";
import { trNow } from "../model/localeNow";

/**
 * Ports the removal transaction needs from the workspace. Grouped by
 * responsibility so the hook reads as one transaction, not as ten arguments.
 */
export type SessionRemovalDeps = {
  sessionsRef: RefObject<Session[]>;
  history: readonly SessionSummary[];
  sidebarCwd: string;
  tabCloseScope: WorkspaceTabCloseScope;
  /** In-flight guards shared with the rest of the workspace. */
  locks: {
    removing: RefObject<Set<string>>;
    switchingWorktrees: RefObject<Map<string, string>>;
    deleteConfirmationPending: RefObject<boolean>;
  };
  persistence: {
    invalidateLoadedSession: (sessionId: string) => void;
    pendingPersist: RefObject<Map<string, Session>>;
  };
  provider: {
    purgeProviderSession: (sessionId: string) => Promise<void>;
    purgeProviderSessionQuietly: (sessionId: string) => Promise<void>;
  };
  openSessionDeleteDialog: (sessionId: string) => Promise<boolean>;
  /** The only part that mutates workspace state; owned by the caller. */
  workspace: {
    snapshot(): Workspace;
    apply(change: WorkspaceChange): void;
    confirm(tabs: WorkspaceTab[], mode: SessionRemovalMode): Promise<boolean>;
  };
  stop: (sessionId: string) => Promise<unknown>;
};

/**
 * Runs one archive or delete transaction.
 *
 * Guarding, seeding the replacement tab, choosing the provider purge behavior
 * and reporting a failure live here. The workspace mutation stays behind the
 * `workspace` port so this hook never touches tabs, files or caches directly.
 */
export function useSessionRemoval(deps: SessionRemovalDeps) {
  // The port is rebuilt on every render; keep the newest one without making
  // the removal callback change identity on every render.
  const current = useRef(deps);
  current.current = deps;

  const onRemoveHistorySession = useCallback(
    async (
      sessionId: string,
      mode: SessionRemovalMode,
      skipDeleteConfirm = false,
      origin: "ui" | "cli" = "ui",
      /**
       * Send a failed provider delete back to the caller instead of warning
       * here: the confirmation dialog keeps the choice open for a retry.
       */
      surfaceProviderErrors = false,
    ): Promise<boolean> => {
      const {
        sessionsRef,
        history,
        sidebarCwd,
        tabCloseScope,
        locks,
        persistence,
        provider,
        openSessionDeleteDialog,
        stop,
      } = current.current;
      const workspace = current.current.workspace;
      if (
        locks.removing.current.has(sessionId) ||
        locks.switchingWorktrees.current.has(sessionId) ||
        // The confirmation dialog drives its own confirmed removal.
        (locks.deleteConfirmationPending.current && !surfaceProviderErrors)
      )
        return false;
      if (mode === "delete" && !skipDeleteConfirm) {
        // A caller that did not confirm routes through the dialog: the answer
        // there is what lets the removal proceed.
        void openSessionDeleteDialog(sessionId);
        return false;
      }
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const summary = history.find((entry) => entry.id === sessionId);
      const seed = open ?? summary;
      locks.removing.current.add(sessionId);
      persistence.invalidateLoadedSession(sessionId);
      persistence.pendingPersist.current.delete(sessionId);
      try {
        const remover = createSessionRemover({
          mode,
          preserveOpenFiles: origin === "cli",
          scope: tabCloseScope,
          purgeProviderSession: surfaceProviderErrors
            ? provider.purgeProviderSession
            : provider.purgeProviderSessionQuietly,
          replacement: {
            harness: seed?.harness ?? "opencode",
            cwd: seed?.cwd ?? sidebarCwd,
            model: seed?.model,
            runtimeMode: seed?.runtimeMode,
            modelSettings: open?.modelSettings,
          },
          workspace,
          confirm: (tabs, removalMode) =>
            origin === "cli"
              ? Promise.resolve(true)
              : workspace.confirm(tabs, removalMode),
          stop,
        });
        const removed = await remover.remove(sessionId);
        if (removed) clearComposerDraft(sessionId);
        return removed;
      } catch (error) {
        if (surfaceProviderErrors) throw error;
        if (origin === "cli") throw error;
        const detail = error instanceof Error ? error.message : String(error);
        void message(
          trNow(
            mode === "archive"
              ? "app.conversation_remove_failed"
              : "app.conversation_delete_failed",
            { detail },
          ),
          {
            title: "KernelCode",
            kind: "error",
          },
        );
        return false;
      } finally {
        locks.removing.current.delete(sessionId);
      }
    },
    [],
  );

  return { onRemoveHistorySession };
}
