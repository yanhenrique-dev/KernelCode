import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

import { useApprovalHandlers } from "../hooks/useApprovalHandlers";
import { useWorkspaceOrchestrationCli } from "./useWorkspaceOrchestrationCli";
import { useWorkspaceOrchestrationEngine } from "./useWorkspaceOrchestrationEngine";
import { useWorkspaceOrchestrationSessions } from "./useWorkspaceOrchestrationSessions";

/** Session/worker effects, engine bindings and CLI launch for orchestration. */
export function useWorkspaceOrchestration(state: WorkspaceBtwCommandsState) {
  const {
    decideMonoBlockRef,
    focusOpenSession,
    onSelectHistorySession,
    sessionsRef,
    setInspectedWorkerId,
  } = state;

  const {
    onApproval,
    onQuestionReply,
    onQuestionInteraction,
    onOpenApprovalSession,
  } = useApprovalHandlers({
    sessionsRef,
    decideMonoBlockRef,
    focusOpenSession,
    onSelectHistorySession,
    setInspectedWorkerId,
  });

  useWorkspaceOrchestrationSessions(state);
  useWorkspaceOrchestrationEngine(state);
  useWorkspaceOrchestrationCli(state);

  return {
    ...state,
    onApproval,
    onQuestionReply,
    onQuestionInteraction,
    onOpenApprovalSession,
  };
}

export type WorkspaceOrchestrationState = ReturnType<
  typeof useWorkspaceOrchestration
>;
