import { useCallback, type RefObject } from "react";
import { message } from "../../platform/tauri/dialogs";
import {
  archiveHarnessProviderSession,
  deleteHarnessProviderSession,
} from "../../integrations/harness/core/registry";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { Session } from "../../features/sessions/model/session";
import { trNow } from "../model/localeNow";

/**
 * Mirrors local session changes onto the provider that owns the session.
 *
 * The local state is authoritative: an archive or delete already happened
 * before these run. A provider that refuses or is unreachable therefore warns
 * instead of undoing the local change, except for an interactive delete, which
 * keeps its dialog open for a retry.
 */
export function useProviderSessionSync({
  sessionsRef,
  history,
}: {
  sessionsRef: RefObject<Session[]>;
  history: readonly SessionSummary[];
}) {
  /**
   * Delete the session on the provider. No-op for a session that never reached
   * one; throws when the provider refuses or cannot be reached, because the
   * dialog keeps that choice open for a retry.
   */
  const purgeProviderSession = useCallback(
    async (sessionId: string): Promise<void> => {
      const seed =
        sessionsRef.current.find((session) => session.id === sessionId) ??
        history.find((entry) => entry.id === sessionId);
      if (!seed) return;
      await deleteHarnessProviderSession(seed.harness, {
        sessionId,
        providerSessionId: seed.providerSessionId ?? "",
        cwd: seed.cwd,
      });
    },
    [history, sessionsRef],
  );

  /** Background removals cannot stop for a retry: a failed purge only warns. */
  const purgeProviderSessionQuietly = useCallback(
    async (sessionId: string): Promise<void> => {
      try {
        await purgeProviderSession(sessionId);
      } catch (error) {
        void message(
          trNow("app.provider_delete_failed", {
            detail: error instanceof Error ? error.message : String(error),
          }),
          { title: "KernelCode", kind: "warning" },
        );
      }
    },
    [purgeProviderSession],
  );

  /**
   * Archive the session on the provider, so the archived state is the same
   * wherever the provider shows its own session list. The local archive
   * already happened, so a failure only warns.
   */
  const archiveProviderSessionQuietly = useCallback(
    async (sessionId: string, archived: boolean): Promise<void> => {
      const seed =
        sessionsRef.current.find((session) => session.id === sessionId) ??
        history.find((entry) => entry.id === sessionId);
      if (!seed?.providerSessionId) return;
      try {
        await archiveHarnessProviderSession(seed.harness, {
          sessionId,
          providerSessionId: seed.providerSessionId,
          cwd: seed.cwd,
          archived,
        });
      } catch (error) {
        void message(
          trNow("app.provider_archive_failed", {
            detail: error instanceof Error ? error.message : String(error),
          }),
          { title: "KernelCode", kind: "warning" },
        );
      }
    },
    [history, sessionsRef],
  );

  return {
    purgeProviderSession,
    purgeProviderSessionQuietly,
    archiveProviderSessionQuietly,
  };
}
