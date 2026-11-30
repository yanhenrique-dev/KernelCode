import type { WorkspaceFoundationState } from "./WorkspaceFoundation";

import { isBlankSession } from "../../features/projects/model/projectReturn";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { subscribePickerVisibility } from "../../features/sessions/model/models";
import { subscribeHarnessAvailability } from "../../integrations/harness/core/availability";
import { subscribeProjectProviders } from "../../features/sessions/model/projectProviders";
import { useCallback } from "react";
import { useEffect } from "react";
import { sameSettings } from "../../shared/lib/settings";
import { cancelHarnessTurn } from "../../integrations/harness";
import { isLiveHarness } from "../../integrations/harness";
import { probeHarnessAvailability } from "../../integrations/harness";
import { refreshHarnessCatalogs } from "../../integrations/harness";
import { startHarnessBridge } from "../../integrations/harness";
import { stopHarnessSession } from "../../integrations/harness";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import { finishSessionTurn } from "./workspaceModelBridge";
import { mergeModelSettings } from "../../features/sessions/model/models";
import { resolveModel } from "../../features/sessions/model/models";
import { repairBlankSessionProvider } from "../../features/sessions/model/session";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import type { Session } from "../../features/sessions/model/session";
import { bindResumedSessions } from "../data/appLifecycle";
import { isAppQuitting } from "../data/appLifecycle";
import { persistQuitState } from "../data/appLifecycle";
import { reapWindowRuntime } from "../data/appLifecycle";

export function useWorkspaceHarness(state: WorkspaceFoundationState) {
  const {
    activeTabIdRef,
    harnessEvents,
    lastDockSideRef,
    projectCwdRef,
    projectTerminalsRef,
    readProjectReturnMemory,
    resumed,
    sessionsRef,
    setSessions,
    tabsRef,
    turnGen,
  } = state;

  const flushHarnessEvents = harnessEvents.flush;
  const flushForegroundHarnessEvents = harnessEvents.flushForeground;

  const stopSessionForRemoval = useCallback(
    async (sessionId: string): Promise<Session | undefined> => {
      await orchestrator.stopForSession(sessionId);
      const open = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!open?.busy) return open;

      turnGen.current.set(sessionId, (turnGen.current.get(sessionId) ?? 0) + 1);
      flushHarnessEvents();
      await Promise.all(
        sessionChildHarnesses(open).map(async (harness) => {
          await cancelHarnessTurn(harness, sessionId).catch(() => undefined);
          await stopHarnessSession(harness, sessionId);
        }),
      );
      await finishSessionTurn(sessionId, sessionWorkCwd(open));
      flushHarnessEvents();
      return sessionsRef.current.find((session) => session.id === sessionId);
    },
    [flushHarnessEvents],
  );

  const enqueueHarnessEvent = harnessEvents.enqueue;

  useEffect(() => {
    if (resumed?.sessions.length) bindResumedSessions(resumed.sessions);
    const stopBridge = startHarnessBridge();
    const reap = () => {
      if (isAppQuitting()) return;
      void persistQuitState(
        sessionsRef.current,
        tabsRef.current,
        activeTabIdRef.current,
        projectCwdRef.current,
        readProjectReturnMemory(),
        "unload",
        projectTerminalsRef.current,
        lastDockSideRef.current ?? undefined,
      ).finally(() => {
        void reapWindowRuntime(
          sessionsRef.current,
          tabsRef.current,
          projectTerminalsRef.current,
        );
      });
    };
    window.addEventListener("pagehide", reap);
    window.addEventListener("beforeunload", reap);
    return () => {
      window.removeEventListener("pagehide", reap);
      window.removeEventListener("beforeunload", reap);
      stopBridge();
      harnessEvents.cancelScheduled();
    };
  }, [resumed, readProjectReturnMemory, harnessEvents]);

  useEffect(() => {
    void probeHarnessAvailability();
    // Only the harnesses already in this window. Probing every installed CLI
    // at boot left unused agents running in the background.
    const harnesses = [
      ...new Set(sessionsRef.current.map((session) => session.harness)),
    ];
    void refreshHarnessCatalogs(harnesses).then(() => {
      setSessions((prev) =>
        prev.map((session) => {
          if (!isLiveHarness(session.harness)) return session;
          const resolved = resolveModel(session.harness, session.model);
          const modelSettings = mergeModelSettings(
            resolved,
            session.modelSettings,
          );
          if (resolved.id !== session.model && !isBlankSession(session)) {
            // A live catalog that does not list the model a saved
            // conversation used is not a reason to move that session to
            // another model; it may come back when the provider reports it.
            return session;
          }
          if (
            resolved.id === session.model &&
            sameSettings(modelSettings, session.modelSettings)
          ) {
            return session;
          }
          return { ...session, model: resolved.id, modelSettings };
        }),
      );
    });
  }, []);

  // A blank tab saved before its provider was hidden must not resurrect that
  // provider on reopen. Retarget it once the installer probe or the provider
  // settings settle; a conversation keeps the provider it actually used.
  useEffect(() => {
    let cancelled = false;
    const repair = () => {
      if (cancelled) return;
      setSessions((prev) => {
        let changed = false;
        const next = prev.map((session) => {
          const repaired = repairBlankSessionProvider(
            session,
            isBlankSession(session),
          );
          if (repaired === session) return session;
          if (
            repaired.harness === session.harness &&
            repaired.model === session.model
          ) {
            return session;
          }
          changed = true;
          return repaired;
        });
        return changed ? next : prev;
      });
    };
    repair();
    void probeHarnessAvailability().then(repair);
    const stop = [
      subscribeHarnessAvailability(repair),
      subscribePickerVisibility(repair),
      subscribeProjectProviders(repair),
    ];
    return () => {
      cancelled = true;
      for (const unsubscribe of stop) unsubscribe();
    };
  }, [setSessions]);

  return {
    ...state,
    flushHarnessEvents,
    flushForegroundHarnessEvents,
    stopSessionForRemoval,
    enqueueHarnessEvent,
  };
}


export type WorkspaceHarnessState = ReturnType<typeof useWorkspaceHarness>;
