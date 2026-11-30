import type { WorkspaceBtwState } from "./useWorkspaceBtw";

import { useStopTurn } from "../hooks/useStopTurn";
import { trNow } from "../model/localeNow";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { useCallback } from "react";
import { useEffect } from "react";
import { applyHarnessEvent } from "../../integrations/harness";
import { canCompactHarnessContext } from "../../integrations/harness";
import { compactHarnessContext } from "../../integrations/harness";
import { runHarnessCommand } from "../../integrations/harness";
import { isLiveHarness } from "../../integrations/harness";
import { HARNESS_TITLE } from "../../features/sessions/model/session";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import type { GoalAction } from "../../features/sessions/model/goalCommand";
import { operatorEnabledInThread } from "../../features/sessions/model/operatorCommand";
import { isMonoSession } from "../../features/monos/model/mono";
import { remoteSessionActions } from "../../features/connections/model/remoteSessionActions";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";
import { continuePrompt } from "../../features/sessions/model/inFlight";
import { canAutoContinue } from "../../features/sessions/model/inFlight";

export function useWorkspaceBtwCommands(state: WorkspaceBtwState) {
  const {
    activeTabIdRef,
    autoContinueKey,
    enqueueHarnessEvent,
    flushHarnessEvents,
    monoViewIdRef,
    onSubmit,
    projectTerminalFocusedRef,
    sessionsRef,
    setSessions,
    stopSettlingRef,
    t,
    tabsRef,
    turnGen,
  } = state;

  useEffect(() => {
    if (!autoContinueKey) return;
    const ids = autoContinueKey.split("\n");
    // Delay past React StrictMode's dev remount so Continue is not claimed
    // against a discarded tree (sessionStorage also survives Vite reloads).
    const timer = window.setTimeout(() => {
      for (const id of ids) {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (
          !session ||
          !canAutoContinue(session) ||
          !isLiveHarness(session.harness)
        ) {
          continue;
        }
        onSubmit(id, continuePrompt());
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoContinueKey, onSubmit]);

  const onCompactContext = useCallback(
    (sessionId: string) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (current && remoteProjectFor(current.cwd))
        return remoteSessionActions(sessionId)?.compact() ?? false;
      if (!current || current.busy || current.worktreeRemoved) return false;
      if (!canCompactHarnessContext(current.harness)) {
        const unsupported = sessionsRef.current.map((session) =>
          session.id === sessionId
            ? applyHarnessEvent(session, {
                type: "status",
                text: t("app.session.compact_unsupported", {
                  harness: HARNESS_TITLE[current.harness],
                }),
              })
            : session,
        );
        sessionsRef.current = unsupported;
        setSessions(unsupported);
        return true;
      }

      const gen = (turnGen.current.get(sessionId) ?? 0) + 1;
      turnGen.current.set(sessionId, gen);
      const workCwd = sessionWorkCwd(current);
      const started = sessionsRef.current.map((session) =>
        session.id === sessionId
          ? applyHarnessEvent(
              { ...session, busy: true, compacting: true },
              { type: "status", text: trNow("app.compaction_started") },
            )
          : session,
      );
      sessionsRef.current = started;
      setSessions(started);

      void (async () => {
        try {
          await compactHarnessContext({
            harness: current.harness,
            sessionId,
            cwd: workCwd,
            model: current.model,
            modelSettings: current.modelSettings,
            runtimeMode: current.runtimeMode,
            ephemeral: current.ephemeral === true,
            controlsAgents:
              isMonoSession(sessionId) ||
              operatorEnabledInThread(current.blocks) ||
              orchestrator.run(sessionId)?.status === "active",
            onEvent: (event) => {
              if (turnGen.current.get(sessionId) !== gen) return;
              enqueueHarnessEvent(sessionId, event);
            },
          });
          if (turnGen.current.get(sessionId) !== gen) return;
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: trNow("app.compaction_finished"),
          });
        } catch (error: unknown) {
          if (turnGen.current.get(sessionId) !== gen) return;
          enqueueHarnessEvent(sessionId, {
            type: "session.error",
            message:
              error instanceof Error
                ? error.message
                : t("app.session.compact_failed", {
                    harness: current.harness,
                  }),
          });
        } finally {
          if (turnGen.current.get(sessionId) === gen) {
            flushHarnessEvents();
            const finished = sessionsRef.current.map((session) =>
              session.id === sessionId
                ? { ...session, busy: false, compacting: false }
                : session,
            );
            sessionsRef.current = finished;
            setSessions(finished);
          }
        }
      })();
      return true;
    },
    [enqueueHarnessEvent, flushHarnessEvents],
  );

  const onGoalCommand = useCallback(
    (sessionId: string, action: GoalAction) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current || current.worktreeRemoved) return;
      if (remoteProjectFor(current.cwd)) return;
      void (async () => {
        try {
          await runHarnessCommand({
            harness: current.harness,
            sessionId,
            cwd: sessionWorkCwd(current),
            model: current.model,
            modelSettings: current.modelSettings,
            runtimeMode: current.runtimeMode,
            command: { name: "goal", text: action },
            onEvent: (event) => enqueueHarnessEvent(sessionId, event),
          });
        } catch (error: unknown) {
          enqueueHarnessEvent(sessionId, {
            type: "session.error",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      })();
    },
    [enqueueHarnessEvent],
  );

  const onStop = useStopTurn({
    sessionsRef,
    turnGen,
    stopSettlingRef,
    tabsRef,
    monoViewIdRef,
    activeTabIdRef,
    projectTerminalFocusedRef,
    flushHarnessEvents,
    setSessions,
  });

  return {
    ...state,
    onCompactContext,
    onGoalCommand,
    onStop,
  };
}


export type WorkspaceBtwCommandsState = ReturnType<typeof useWorkspaceBtwCommands>;
