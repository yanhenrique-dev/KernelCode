import { useCallback, type MutableRefObject } from "react";
import { type Session } from "../../features/sessions/model/session";
import { isMonoSession } from "../../features/monos/model/mono";
import {
  takeRelayedApproval,
} from "../../features/monos/model/monoHabits";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";
import { remoteSessionActions } from "../../features/connections/model/remoteSessionActions";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import {
  respondHarnessApproval,
  respondHarnessQuestion,
  keepHarnessQuestionOpen,
} from "../../integrations/harness";
import type { ApprovalDecision } from "../../integrations/harness/core/types";
import type { UserQuestionReply } from "../../features/sessions/model/userQuestion";

type Options = {
  sessionsRef: MutableRefObject<Session[]>;
  decideMonoBlockRef: MutableRefObject<
    (
      monoId: string,
      blockId: string,
      decision: "allow" | "always" | "deny" | "cancelled",
    ) => void
  >;
  focusOpenSession: (id: string) => boolean;
  onSelectHistorySession: (id: string) => Promise<unknown>;
  setInspectedWorkerId: (id: string | null) => void;
};

/** Approvals and questions routed to the local harness or a remote session. */
export function useApprovalHandlers({
  sessionsRef,
  decideMonoBlockRef,
  focusOpenSession,
  onSelectHistorySession,
  setInspectedWorkerId,
}: Options) {
  const onApproval = useCallback(
    (sessionId: string, requestId: number, decision: ApprovalDecision) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (!session || session.worktreeRemoved) return;
      // An approval a habit's hidden run asked for, put to the user in the
      // Mono's chat: answer the run, and settle the question in the chat.
      if (isMonoSession(sessionId)) {
        const asked = session.blocks.find(
          (block) => block.monoHabit && block.approval?.requestId === requestId,
        );
        if (asked) {
          const relay = takeRelayedApproval(sessionId, requestId);
          const run = relay
            ? sessionsRef.current.find((s) => s.id === relay.runId)
            : undefined;
          if (relay && run)
            respondHarnessApproval(
              run.harness,
              run.id,
              relay.requestId,
              decision,
            );
          decideMonoBlockRef.current(
            sessionId,
            asked.id,
            relay && run
              ? decision === "deny"
                ? "deny"
                : "allow"
              : "cancelled",
          );
          return;
        }
      }
      if (remoteProjectFor(session.cwd)) {
        remoteSessionActions(sessionId)?.approve(requestId, decision);
        return;
      }
      respondHarnessApproval(session.harness, sessionId, requestId, decision);
    },
    [decideMonoBlockRef, sessionsRef],
  );

  const onQuestionReply = useCallback(
    (sessionId: string, requestId: number, reply: UserQuestionReply) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (!session || session.worktreeRemoved) return;
      if (remoteProjectFor(session.cwd)) {
        remoteSessionActions(sessionId)?.answer(requestId, reply);
        return;
      }
      respondHarnessQuestion(session.harness, sessionId, requestId, reply);
    },
    [sessionsRef],
  );

  const onQuestionInteraction = useCallback(
    (sessionId: string, requestId: number) => {
      const session = sessionsRef.current.find((s) => s.id === sessionId);
      if (session && remoteProjectFor(session.cwd)) return;
      if (session && !session.worktreeRemoved)
        keepHarnessQuestionOpen(session.harness, sessionId, requestId);
    },
    [sessionsRef],
  );

  const onOpenApprovalSession = useCallback(
    (sessionId: string) => {
      const parentId =
        sessionsRef.current.find((session) => session.id === sessionId)
          ?.orchestrationLeadId ?? orchestrator.forSession(sessionId)?.leadId;
      if (parentId && parentId !== sessionId) {
        setInspectedWorkerId(sessionId);
        if (!focusOpenSession(parentId)) void onSelectHistorySession(parentId);
      } else if (!focusOpenSession(sessionId)) {
        void onSelectHistorySession(sessionId);
      }
    },
    [focusOpenSession, onSelectHistorySession, sessionsRef, setInspectedWorkerId],
  );

  return {
    onApproval,
    onQuestionReply,
    onQuestionInteraction,
    onOpenApprovalSession,
  };
}
