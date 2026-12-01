import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

import type { OrchestrationHost } from "../../features/orchestration/model/orchestrationPrompt";
import { orchestrationWorkerCleanup } from "./useWorkspaceOrchestrationWorkerCleanup";
import { orchestrationWorkerLaunch } from "./useWorkspaceOrchestrationWorkerLaunch";

/** Worker checkout creation, integration and destructive cleanup. */
export function orchestrationWorkerHost(
  state: WorkspaceBtwCommandsState,
): Pick<
  OrchestrationHost,
  "createWorker" | "integrateWorker" | "cleanupWorker"
> {
  return {
    ...orchestrationWorkerLaunch(state),
    ...orchestrationWorkerCleanup(state),
  };
}
