import { useCallback, type Dispatch, type SetStateAction } from "react";
import { isHabitRun } from "../../features/monos/model/monoHabits";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";
import { resumeMonoUsageLimit } from "../../features/monos/model/monoUsageLimit";
import { upsertSession } from "../../features/sessions/data/sessionStore";
import {
  isPreparingHandoff,
  planComposerSwitch,
} from "../../features/sessions/model/handoff";
import {
  preferredModelSettings,
  resolveModel,
  saveLastModelSettings,
  saveRecentModelChoice,
} from "../../features/sessions/model/models";
import { isMonoSession } from "../../features/monos/model/mono";
import type {
  HarnessId,
  RuntimeMode,
  Session,
} from "../../features/sessions/model/session";
import { resumeUsageLimitedSession } from "../../features/sessions/model/usageLimit";
import type { HarnessEvent } from "../../integrations/harness/core/types";
import {
  applyHarnessRuntimeMode,
  forgetHarnessSession,
} from "../../integrations/harness";
import { withHarnessChoice } from "../model/submissionFacts";

type Options = {
  sessions: {
    ref: { current: Session[] };
    set: Dispatch<SetStateAction<Session[]>>;
  };
  persistSession: (session: Session | undefined) => void;
  enqueueHarnessEvent: (sessionId: string, event: HarnessEvent) => void;
};

/** Picker and runtime-mode changes on a session. The store owns all writes;
 * this hook only routes the choice through the existing model helpers. */
export function useSessionChoiceHandlers({
  sessions,
  persistSession,
  enqueueHarnessEvent,
}: Options) {
  const { ref: sessionsRef, set: setSessions } = sessions;

  const onModelChange = useCallback(
    (sessionId: string, harness: HarnessId, model: string) => {
      const current = sessionsRef.current.find((s) => s.id === sessionId);
      if (!current) return;
      if (isPreparingHandoff(current)) return;
      const resolved = resolveModel(harness, model);
      saveRecentModelChoice(resolved.harness, resolved.id);
      if (current.modelSettings) {
        saveLastModelSettings(current.modelSettings, "fill");
      }
      const modelSettings = preferredModelSettings(
        resolved,
        current.modelSettings,
      );
      const plan = planComposerSwitch(current, harness);
      const recoverLimit =
        !current.busy &&
        !!current.usageLimit &&
        (current.harness !== harness || current.model !== resolved.id);
      if (plan.kind === "empty") {
        void forgetHarnessSession(plan.forget, sessionId);
      }
      const apply = (s: Session): Session => {
        let next = withHarnessChoice(s, harness, resolved.id, modelSettings);
        if (plan.kind === "arm") {
          next = { ...next, pendingSwitch: plan.pending };
        } else if (plan.kind === "revert") {
          next = {
            ...next,
            pendingSwitch: undefined,
            ...(plan.restoreProviderSessionId
              ? { providerSessionId: plan.restoreProviderSessionId }
              : { providerSessionId: undefined }),
            ...(plan.restoreProviderAccountId
              ? { providerAccountId: plan.restoreProviderAccountId }
              : { providerAccountId: undefined }),
          };
        } else if (plan.kind === "empty") {
          next = { ...next, pendingSwitch: undefined };
        }
        return recoverLimit
          ? isMonoSession(sessionId)
            ? resumeMonoUsageLimit(next)
            : resumeUsageLimitedSession(next)
          : next;
      };
      const updated = apply(current);
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? apply(s) : s)),
      );
      // The picker is a saved choice, not just this render: a window closed
      // before the next turn must restore the model the user selected.
      if (!isHabitRun(sessionId)) void upsertSession(updated).catch(() => undefined);
    },
    [sessionsRef, setSessions],
  );

  const onModelSettingsChange = useCallback(
    (sessionId: string, modelSettings: Record<string, string>) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current) return;
      const updated = { ...current, modelSettings };
      saveLastModelSettings(modelSettings);
      // Apply the field to the latest state: a snapshot taken before the
      // update runs would drop any edits made since it was read.
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, modelSettings } : s)),
      );
      // The picker is a saved choice, not just this render: closing the tab
      // before the debounced autosave must still restore the selected effort.
      persistSession(updated);
    },
    [sessionsRef, setSessions, persistSession],
  );

  const onRuntimeModeChange = useCallback(
    (sessionId: string, runtimeMode: RuntimeMode) => {
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, runtimeMode } : s)),
      );
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current || remoteProjectFor(current.cwd)) return;
      // The harness owns the live permission preset; change it now instead of waiting
      // for the next turn. Other harnesses apply the mode when they start.
      void applyHarnessRuntimeMode({
        harness: current.harness,
        sessionId,
        runtimeMode,
      }).catch((error: unknown) => {
        enqueueHarnessEvent(sessionId, {
          type: "session.error",
          message: error instanceof Error ? error.message : String(error),
        });
      });
    },
    [sessionsRef, setSessions, enqueueHarnessEvent],
  );

  return { onModelChange, onModelSettingsChange, onRuntimeModeChange };
}
