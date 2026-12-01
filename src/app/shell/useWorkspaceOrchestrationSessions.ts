import { useEffect } from "react";

import {
  attachOrchestrationWorkers,
  consolidateOrchestrationTabs,
} from "../../features/orchestration/model/orchestrationWorkspace";
import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

/** Mirrors run workers onto sessions and folds preview worker tabs into leads. */
export function useWorkspaceOrchestrationSessions(
  state: WorkspaceBtwCommandsState,
) {
  const {
    activeTabId,
    orchestrationRuns,
    setActiveTabId,
    setSessions,
    setTabs,
    tabs,
  } = state;

  useEffect(() => {
    setSessions((prev) => attachOrchestrationWorkers(prev, orchestrationRuns));
  }, [orchestrationRuns]);

  useEffect(() => {
    const next = consolidateOrchestrationTabs(
      tabs,
      activeTabId,
      orchestrationRuns,
    );
    if (next.tabs !== tabs) setTabs(next.tabs);
    if (next.activeTabId !== activeTabId) setActiveTabId(next.activeTabId);
  }, [tabs, activeTabId, orchestrationRuns]);
}
