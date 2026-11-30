import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";
import { remoteSessionActions } from "../../features/connections/model/remoteSessionActions";
import { completeHandoff, isPreparingHandoff, buildDeterministicHandoff } from "../../features/sessions/model/handoff";
import { finishSessionTurn } from "../../features/sessions/model/checkpoint";
import { focusedBusyAgentSessionId, shouldStopFocusedTurnOnEscape, deferUnhandledEscape } from "../../features/workspace/model/tabKeys";
import { sessionWorkCwd, type Session, type HarnessId } from "../../features/sessions/model/session";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import {
  cancelHarnessTurn,
  stopHarnessSession,
} from "../../integrations/harness/core/registry";
import { stopStreaming } from "../../integrations/harness/core/apply";
import { logError } from "../../shared/lib/log";
import { notifyGitChanged } from "../../platform/tauri/fs";
import { nudgeWatchedFiles } from "../../features/files/model/fileWatch";
import { notifyReviewChanged } from "../../features/sessions/model/checkpoint";
import { nudgeWorkspace } from "../data/fsNudges";
import type { WorkspaceTab } from "../../features/workspace/model/layout";

type Options = {
  sessionsRef: MutableRefObject<Session[]>;
  turnGen: MutableRefObject<Map<string, number>>;
  stopSettlingRef: MutableRefObject<Map<string, Promise<unknown>>>;
  tabsRef: MutableRefObject<WorkspaceTab[]>;
  monoViewIdRef: MutableRefObject<string | null>;
  activeTabIdRef: MutableRefObject<string>;
  projectTerminalFocusedRef: MutableRefObject<boolean>;
  flushHarnessEvents: () => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
};

/** Stop a turn, including the Escape shortcut that targets the focused turn. */
export function useStopTurn({
  sessionsRef,
  turnGen,
  stopSettlingRef,
  tabsRef,
  monoViewIdRef,
  activeTabIdRef,
  projectTerminalFocusedRef,
  flushHarnessEvents,
  setSessions,
}: Options) {

  const onStop = useCallback(
    (sessionId: string, managed = false) => {
      const remote = sessionsRef.current.find((s) => s.id === sessionId);
      if (remote && remoteProjectFor(remote.cwd)) {
        remoteSessionActions(sessionId)?.stop();
        return;
      }
      if (!managed) {
        const stopping = orchestrator.stopForSession(sessionId);
        if (stopping) {
          void stopping.catch(logError);
          return stopping;
        }
      }
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      turnGen.current.set(sessionId, (turnGen.current.get(sessionId) ?? 0) + 1);
      flushHarnessEvents();
      const cancelling = Promise.all(
        (session ? sessionChildHarnesses(session) : []).map(async (id: HarnessId) => {
          try {
            await cancelHarnessTurn(id, sessionId);
          } finally {
            await stopHarnessSession(id, sessionId);
          }
        }),
      );
      const checkpointFinished = session
        ? finishSessionTurn(sessionId, sessionWorkCwd(session), {
            after: cancelling.catch(() => undefined),
          })
        : Promise.resolve();
      stopSettlingRef.current.set(sessionId, cancelling);
      const clearSettling = () => {
        if (stopSettlingRef.current.get(sessionId) === cancelling)
          stopSettlingRef.current.delete(sessionId);
      };
      void cancelling.then(clearSettling, clearSettling);
      void cancelling.catch(logError);
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== sessionId) return s;
          const stopped = stopStreaming(s);
          const completed = isPreparingHandoff(stopped)
            ? completeHandoff(stopped, buildDeterministicHandoff(stopped))
            : stopped;
          const ready = { ...completed, worktreePreparing: undefined };
          return ready.queuedMessages?.length
            ? { ...ready, queueStatus: "paused" }
            : ready;
        }),
      );
      if (session) {
        notifyReviewChanged(sessionId);
        nudgeWorkspace(sessionWorkCwd(session));
        notifyGitChanged();
        nudgeWatchedFiles();
        window.setTimeout(() => nudgeWatchedFiles(), 150);
      } else {
        notifyReviewChanged(sessionId);
      }
      return Promise.all([cancelling, checkpointFinished]);
    },
    [flushHarnessEvents, setSessions, sessionsRef, stopSettlingRef, turnGen],
  );

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      const focusedBusySessionId = () => {
        const agentId = monoViewIdRef.current;
        if (agentId) {
          return sessionsRef.current.find((session) => session.id === agentId)
            ?.busy
            ? agentId
            : undefined;
        }
        return focusedBusyAgentSessionId(
          activeTabIdRef.current,
          tabsRef.current,
          sessionsRef.current,
          projectTerminalFocusedRef.current,
        );
      };
      const target = event.target instanceof Element ? event.target : null;
      const inTerminal = Boolean(target?.closest(".kernelcode-terminal"));
      const activeTabId = activeTabIdRef.current;
      const sessionId = focusedBusySessionId();
      if (
        !sessionId ||
        !shouldStopFocusedTurnOnEscape(event, {
          inTerminal,
          focusedSessionBusy: true,
        })
      ) {
        return;
      }

      // Other surfaces (drag/reorder included) can claim Escape later in the
      // same keydown dispatch. Defer the destructive stop until every handler
      // has had a chance to preventDefault, then verify focus did not move.
      deferUnhandledEscape(event, () => {
        const stillFocusedSessionId = focusedBusySessionId();
        if (
          activeTabIdRef.current !== activeTabId ||
          stillFocusedSessionId !== sessionId
        ) {
          return;
        }
        onStop(sessionId);
      });
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [activeTabIdRef, monoViewIdRef, onStop, projectTerminalFocusedRef, sessionsRef, tabsRef]);

  return onStop;
}
