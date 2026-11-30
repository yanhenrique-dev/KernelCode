import type { WorkspaceAutomationState } from "./useWorkspaceAutomation";

import { enqueueMonoSessionCompletion } from "../../features/monos/model/monoSessionCompletion";
import { MonoSessionCompletionBatches } from "../../features/monos/model/monoSessionCompletion";
import { isPrimaryWindow } from "../overlays/useWindowCloseGuard";
import { useSessionLaunch } from "../hooks/useSessionLaunch";
import { listen } from "../../platform/tauri/events";
import { useCallback } from "react";
import { useEffect } from "react";
import { useRef } from "react";
import { SYSTEM_RESUMED_EVENT } from "../../shared/lib/systemEvents";
import { useDiscordPresence } from "../hooks/useDiscordPresence";
import { useSleepInhibitor } from "../hooks/useSleepInhibitor";
import { resumeOpenCodeStreams } from "../../integrations/harness";
import type { QueuedMessage } from "../../features/sessions/model/session";
import { isMonoSession } from "../../features/monos/model/mono";
import { claimDueAutomations } from "../../features/automations/data/automations";
import { recoverAutomationRuns } from "../../features/automations/data/automations";

export function useWorkspaceAutomationRecovery(state: WorkspaceAutomationState) {
  const {
    appendTab,
    automationRecoveryCutoffRef,
    automationRecoveryRef,
    ensureOpenSession,
    launchAutomation,
    onSaveDraft,
    projectCwd,
    removingSessionIds,
    sessions,
    sessionsRef,
    setActiveTabId,
    setAutomationsViewOpen,
    setComposerFocused,
    setInboxViewOpen,
    setNotesViewOpen,
    setProjectCwd,
    setRecents,
    setSearchViewOpen,
    setSessions,
    setSidebarTab,
    setTabs,
    submitSession,
    tabsRef,
    turnGen,
  } = state;

  const queueMonoSessionCompletion = useCallback(
    async (
      monoId: string,
      message: QueuedMessage,
      current: () => QueuedMessage | undefined = () => message,
    ) => {
      if (!isMonoSession(monoId) || removingSessionIds.current.has(monoId))
        return;
      if (
        !(await ensureOpenSession(monoId)) ||
        removingSessionIds.current.has(monoId)
      )
        return;
      setSessions((previous) => {
        const latest = current();
        return latest
          ? previous.map((session) =>
              session.id === monoId
                ? enqueueMonoSessionCompletion(session, latest)
                : session,
            )
          : previous;
      });
    },
    [ensureOpenSession],
  );
  const queueMonoSessionCompletionRef = useRef(queueMonoSessionCompletion);
  queueMonoSessionCompletionRef.current = queueMonoSessionCompletion;
  const monoCompletionBatches = useRef<MonoSessionCompletionBatches | null>(
    null,
  );
  if (!monoCompletionBatches.current) {
    monoCompletionBatches.current = new MonoSessionCompletionBatches(
      (monoId, message, current) =>
        queueMonoSessionCompletionRef.current(monoId, message, current),
    );
  }
  useEffect(() => {
    monoCompletionBatches.current!.closeInactive(({ monoId, turn }) => {
      const mono = sessionsRef.current.find((session) => session.id === monoId);
      return !!mono?.busy && turnGen.current.get(monoId) === turn;
    });
  }, [sessions]);

  const { launchSession } = useSessionLaunch({
    session: { ref: sessionsRef, setSessions },
    tabs: { ref: tabsRef, setTabs, append: appendTab },
    project: { setCwd: setProjectCwd, setRecents },
    view: {
      setActiveTabId,
      setComposerFocused,
      setSidebarTab,
      closeSearch: () => setSearchViewOpen(false),
      closeInbox: () => setInboxViewOpen(false),
      closeNotes: () => setNotesViewOpen(false),
      closeAutomations: () => setAutomationsViewOpen(false),
    },
    submit: { submit: submitSession, saveDraft: onSaveDraft },
  });

  const ensureAutomationRecovery = useCallback(() => {
    // Recovery cancels runs it thinks are dead and relaunches pending ones
    // without a cross-window claim. Only the boot window may do that.
    if (!isPrimaryWindow()) return Promise.resolve();
    if (!automationRecoveryRef.current) {
      const recovery = (async () => {
        const pending = await recoverAutomationRuns(
          automationRecoveryCutoffRef.current,
        );
        for (const item of pending) {
          await launchAutomation(
            item.automation,
            item.run,
            false,
            item.run.prompt ?? item.automation.prompt,
          ).catch(() => undefined);
        }
      })();
      automationRecoveryRef.current = recovery.catch((error: unknown) => {
        automationRecoveryRef.current = null;
        throw error;
      });
    }
    return automationRecoveryRef.current;
  }, [launchAutomation]);

  useEffect(() => {
    let disposed = false;
    let evaluating = false;
    const evaluate = async () => {
      if (disposed || evaluating) return;
      evaluating = true;
      try {
        await ensureAutomationRecovery();
        const due = await claimDueAutomations();
        for (const item of due) {
          if (disposed) break;
          void launchAutomation(item.automation, item.run).catch(
            () => undefined,
          );
        }
      } catch {
        // Scheduling retries on the next tick; individual claimed runs record
        // launch failures in launchAutomation.
      } finally {
        evaluating = false;
      }
    };
    void evaluate();
    const timer = window.setInterval(() => void evaluate(), 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void evaluate();
    };
    // A suspend leaves the schedule overdue and can leave a stream silent.
    const unlistenResumed = listen(SYSTEM_RESUMED_EVENT, () => {
      void resumeOpenCodeStreams();
      void evaluate();
    });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void unlistenResumed.then((off) => off()).catch(() => undefined);
    };
  }, [ensureAutomationRecovery, launchAutomation]);

  // The sleep inhibitor follows the turns actually running. Sending the whole
  // set means a finished or crashed turn cannot keep the machine awake.
  useSleepInhibitor(sessions);
  useDiscordPresence({
    sessions,
    projectCwd,
    active: isPrimaryWindow(),
  });

  return {
    ...state,
    monoCompletionBatches,
    launchSession,
    ensureAutomationRecovery,
  };
}


export type WorkspaceAutomationRecoveryState = ReturnType<typeof useWorkspaceAutomationRecovery>;
