import { useCallback } from "react";

import type { ApprovalDecision, UserQuestionReply } from "../../../integrations/harness";
import type { MonoLook } from "../../monos/model/mono";
import { useTaskListDock } from "../hooks/useTaskListDock";
import { latestPlanBlockId } from "../model/plan";
import { isAstraModel } from "../model/astraWelcome";
import { isOpus55Model } from "../model/opusWelcome";
import { resolveModel } from "../model/models";
import type { HarnessId, PlanBuildTarget, Session } from "../model/session";
import { latestTaskList, taskListNeedsDock } from "../model/taskList";
import type { SessionBodyActions } from "./sessionBodyProps";

type Input = {
  session: Session;
  actions: SessionBodyActions;
  agent: MonoLook | undefined;
  transcriptScope: HTMLDivElement | null;
  transcriptScroller: HTMLDivElement | null;
};

/** Session-scoped callbacks and the task list pinned above the composer. */
export function useSessionBodyActions({
  session,
  actions,
  agent,
  transcriptScope,
  transcriptScroller,
}: Input) {
  const focusPane = useCallback(
    () => actions.onFocus(session.id),
    [actions, session.id],
  );
  const approve = useCallback(
    (requestId: number, decision: ApprovalDecision) =>
      actions.onApproval(session.id, requestId, decision),
    [actions, session.id],
  );
  const replyQuestion = useCallback(
    (requestId: number, reply: UserQuestionReply) =>
      actions.onQuestionReply(session.id, requestId, reply),
    [actions, session.id],
  );
  const openPlan = useCallback(
    (blockId: string) => actions.onOpenPlan(session.id, blockId),
    [actions, session.id],
  );
  const latestPlanId = latestPlanBlockId(session.blocks);
  const buildPlan = useCallback(
    (blockId: string, target?: PlanBuildTarget) =>
      actions.onBuildPlan(session.id, blockId, target),
    [actions, session.id],
  );
  const chooseModel = useCallback(
    (harness: HarnessId, model: string) => {
      actions.onModelChange(session.id, harness, model);
      const selected = resolveModel(harness, model);
      // A new key restarts the animation and its cleanup timer on every pick.
      const kind = isAstraModel(selected)
        ? "astra"
        : isOpus55Model(selected)
          ? "opus"
          : null;
      actions.onModelWelcome(kind);
    },
    [actions, session.id],
  );

  const taskList = latestTaskList(session.blocks);
  const taskCardOutside = useTaskListDock({
    blockId: taskList?.blockId,
    scope: transcriptScope,
    scroller: transcriptScroller,
  });
  // Only while the turn runs: an idle session keeps its list in the
  // transcript, so a list from a finished turn (or from the harness it was
  // switched away from) cannot pin itself above the composer.
  const showTaskDock =
    !agent &&
    !!taskList &&
    taskCardOutside &&
    taskListNeedsDock(taskList.items, !!session.busy);

  return {
    focusPane,
    approve,
    replyQuestion,
    openPlan,
    latestPlanId,
    buildPlan,
    chooseModel,
    taskList,
    showTaskDock,
  };
}
