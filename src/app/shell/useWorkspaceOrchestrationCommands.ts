import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

import { submitWithSettlement } from "../model/managedSubmission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import { invoke } from "../../platform/tauri/invoke";
import type { OrchestrationHost } from "../../features/orchestration/model/orchestrationPrompt";
import {
  appendSteerUser,
  canSteerHarness,
  isLiveHarness,
  respondHarnessApproval,
  respondHarnessQuestion,
  steerHarnessTurn,
  stopHarnessSession,
} from "../../integrations/harness";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import { flushSync } from "react-dom";
import { logError } from "../../shared/lib/log";

/** Message, approval, question and stop commands exposed to the orchestrator. */
export function orchestrationCommandHost(
  state: WorkspaceBtwCommandsState,
): Pick<
  OrchestrationHost,
  "submit" | "steer" | "respondApproval" | "answerQuestion" | "stop"
> {
  const {
    flushHarnessEvents,
    onStop,
    sessionsRef,
    setSessions,
    submitSession,
    t,
  } = state;

  return {
    submit: (id, text, done) => {
      void submitWithSettlement({
        submit: (onSettled) => {
          let acceptance: SubmissionAcceptance = false;
          // Commit an immediate turn before another scheduler update. A
          // deferred submission flushes its own turn after synchronization.
          flushSync(() => {
            acceptance = submitSession(id, text, [], {
              managed: true,
              onSettled,
            });
          });
          return acceptance;
        },
        onSettled: done,
        rejectionMessage: t("app.gate.agent.cannot_accept"),
      }).catch(logError);
    },
    steer: async (id, text) => {
      flushHarnessEvents();
      const session = sessionsRef.current.find((entry) => entry.id === id);
      if (!session) throw new Error(t("app.gate.agent.unavailable"));
      if (!session.busy) throw new Error(t("app.gate.agent.no_turn"));
      if (!isLiveHarness(session.harness) || !canSteerHarness(session.harness))
        throw new Error(
          `${session.harness} cannot take guidance mid-turn. Wait for the turn to finish, then use message.`,
        );
      // Record it on the worker before dispatch, so its own transcript shows
      // why it changed course even if the harness call then fails.
      const next = sessionsRef.current.map((entry) =>
        entry.id === id ? appendSteerUser(entry, text) : entry,
      );
      sessionsRef.current = next;
      setSessions(next);
      await steerHarnessTurn({
        harness: session.harness,
        sessionId: id,
        cwd: sessionWorkCwd(session),
        model: session.model,
        modelSettings: session.modelSettings,
        text,
      });
    },
    respondApproval: (id, requestId, decision) => {
      const session = sessionsRef.current.find((entry) => entry.id === id);
      if (session)
        respondHarnessApproval(session.harness, id, requestId, decision);
    },
    answerQuestion: (id, requestId, reply) => {
      const session = sessionsRef.current.find((entry) => entry.id === id);
      if (session)
        respondHarnessQuestion(session.harness, id, requestId, reply);
    },
    stop: async (id) => {
      const session = sessionsRef.current.find((entry) => entry.id === id);
      onStop(id, true);
      try {
        if (session)
          await Promise.all(
            sessionChildHarnesses(session).map((harness) =>
              stopHarnessSession(harness, id),
            ),
          );
      } finally {
        // Also reap processes left behind by a renderer reload, before the
        // corresponding session has been restored in this window.
        await invoke("harness_kill", { sessionId: id });
        await invoke("control_turn_finished", { sessionId: id });
      }
    },
  };
}
