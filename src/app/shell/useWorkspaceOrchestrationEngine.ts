import { useLayoutEffect } from "react";

import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { modelsFor } from "../../features/sessions/model/models";
import { isHarnessAvailable } from "../../integrations/harness/core/availability";
import { HARNESSES } from "../../features/sessions/model/session";
import { orchestrationCommandHost } from "./useWorkspaceOrchestrationCommands";
import { orchestrationWorkerHost } from "./useWorkspaceOrchestrationWorkers";

/** Binds the orchestration engine to this window's session and worker model. */
export function useWorkspaceOrchestrationEngine(
  state: WorkspaceBtwCommandsState,
) {
  const {
    checkOpenWorktreeFiles,
    flushHarnessEvents,
    onStop,
    sessionsRef,
    submitSession,
  } = state;

  useLayoutEffect(() => {
    const workers = orchestrationWorkerHost(state);
    const commands = orchestrationCommandHost(state);
    orchestrator.bind({
      session: (id) => sessionsRef.current.find((session) => session.id === id),
      sessions: () => sessionsRef.current,
      choices: () =>
        HARNESSES.filter(isHarnessAvailable).map((harness) => ({
          harness,
          models: modelsFor(harness).map(({ id, name }) => ({ id, name })),
        })),
      ...workers,
      ...commands,
    });
  }, [checkOpenWorktreeFiles, submitSession, onStop, flushHarnessEvents]);
}
