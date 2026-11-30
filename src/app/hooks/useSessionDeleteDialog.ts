import { useCallback, useRef, useState, type RefObject } from "react";
import type { ProviderDeleteFailure } from "../../integrations/harness";
import { canDeleteHarnessProviderSession } from "../../integrations/harness";
import {
  listWorktrees,
  worktreeSessionIds,
} from "../../features/source-control/model/worktrees";
import { sessionDisplayTitle } from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type {
  HarnessId,
  Session,
} from "../../features/sessions/model/session";
import { pathKey } from "../../shared/lib/paths";
import { useLocale } from "../../shared/lib/locale";

export type SessionDeleteDialog = {
  sessionId: string;
  title: string;
  harness: HarnessId;
  cwd: string;
  providerSessionId: string;
  providerCanDelete: boolean;
  unusedWorktree?: string;
  busy: boolean;
  error: ProviderDeleteFailure | null;
};

/**
 * The interactive delete confirmation. Asking is separate from performing the
 * removal: the dialog resolves true only after the removal actually happened,
 * so a cancel or a failed provider delete settles as false.
 */
export function useSessionDeleteDialog({
  sessionsRef,
  history,
  sidebarCwd,
  isBlocked,
}: {
  sessionsRef: RefObject<Session[]>;
  history: readonly SessionSummary[];
  sidebarCwd: string;
  isBlocked: (sessionId: string) => boolean;
}) {
  const { t } = useLocale();
  const [sessionDeleteDialog, setSessionDeleteDialog] =
    useState<SessionDeleteDialog>();
  /** Settles the caller waiting on the confirmation dialog. */
  const sessionDeleteResolve = useRef<((deleted: boolean) => void) | null>(
    null,
  );
  const deleteConfirmationPending = useRef(false);

  /** Settle the caller waiting on the confirmation dialog and drop it. */
  const settleSessionDeleteDialog = useCallback((deleted: boolean) => {
    const resolve = sessionDeleteResolve.current;
    sessionDeleteResolve.current = null;
    deleteConfirmationPending.current = false;
    setSessionDeleteDialog(undefined);
    resolve?.(deleted);
  }, []);

  const openSessionDeleteDialog = useCallback(
    (sessionId: string): Promise<boolean> => {
      if (isBlocked(sessionId) || deleteConfirmationPending.current)
        return Promise.resolve(false);
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      const summary = history.find((entry) => entry.id === sessionId);
      const seed = open ?? summary;
      const title = seed
        ? sessionDisplayTitle(seed.title, seed.harness, t)
        : t("app.session.this");
      deleteConfirmationPending.current = true;
      return new Promise<boolean>((resolve) => {
        sessionDeleteResolve.current = resolve;
        void (async () => {
          let unusedWorktree: string | undefined;
          const worktreeCwd = seed?.worktreeCwd;
          if (worktreeCwd) {
            try {
              const { worktrees } = await listWorktrees(seed.cwd);
              const tree = worktrees.find(
                (entry) => pathKey(entry.path) === pathKey(worktreeCwd),
              );
              if (
                tree &&
                !tree.isMain &&
                !tree.locked &&
                tree.branch &&
                worktreeSessionIds(tree, sessionsRef.current).every(
                  (id) => id === sessionId,
                )
              )
                unusedWorktree = tree.path;
            } catch {
              // A failed lookup must never offer filesystem cleanup.
            }
          }
          // Cancelled while the worktree lookup was in flight.
          if (!sessionDeleteResolve.current) return;
          setSessionDeleteDialog({
            sessionId,
            title,
            harness: seed?.harness ?? "opencode",
            cwd: seed?.cwd ?? sidebarCwd,
            providerSessionId: seed?.providerSessionId?.trim() ?? "",
            providerCanDelete: canDeleteHarnessProviderSession(
              seed?.harness ?? "opencode",
            ),
            ...(unusedWorktree ? { unusedWorktree } : {}),
            busy: false,
            error: null,
          });
        })();
      });
    },
    [history, isBlocked, sessionsRef, sidebarCwd, t],
  );

  return {
    sessionDeleteDialog,
    setSessionDeleteDialog,
    deleteConfirmationPending,
    settleSessionDeleteDialog,
    openSessionDeleteDialog,
  };
}
