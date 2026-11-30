import { flushSync } from "react-dom";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { trNow } from "../../model/localeNow";
import type { SubmitOptions } from "../../model/submission";
import { withPlanBuildTarget } from "../../model/submissionFacts";
import { dequeueQueuedMessage } from "../../../features/sessions/model/messageQueue";
import { acknowledgeMonoMessage } from "../../../features/monos/model/monoMessaging";
import { appendPreparingHandoff } from "../../../features/sessions/model/handoff";
import type { EditedResendAttempt } from "../../../features/sessions/model/editLastTurn";
import type {
  Attachment,
  Block,
  PendingHarnessSwitch,
  PlanBuildTarget,
  QueuedMessage,
  Session,
  TurnIntent,
} from "../../../features/sessions/model/session";
import {
  appendUser,
  stopStreaming,
} from "../../../integrations/harness";
import type {
  SubmissionCandidate,
  SubmissionPlan,
  UserTurnCards,
} from "./types";

/** Everything the local transcript needs for the turn the user just sent. */
export type OptimisticTurn = {
  sessionId: string;
  draftBlock: Block | undefined;
  buildTarget: PlanBuildTarget | undefined;
  titleSeed: string;
  isFirstTurn: boolean;
  createDraftWorktree: boolean;
  rawCommand: boolean;
  ciRepair: boolean;
  editedResend: EditedResendAttempt | undefined;
  approvedPlan: Block | undefined;
  intent: TurnIntent;
  queuedMessageId: string | undefined;
  live: boolean;
  queuedMonoMessage: QueuedMessage | undefined;
  visibleText: string;
  visible: Attachment[];
  cards: UserTurnCards;
  pendingSwitch: PendingHarnessSwitch | null;
};

/** Collect the plan and request facts that decide the local turn shape. */
export function buildOptimisticTurn(input: {
  sessionId: string;
  candidate: SubmissionCandidate;
  plan: SubmissionPlan;
  options: SubmitOptions | undefined;
}): OptimisticTurn {
  const { sessionId, candidate, plan, options } = input;
  return {
    sessionId,
    draftBlock: candidate.draftBlock,
    buildTarget: options?.buildTarget,
    titleSeed: plan.titleSeed,
    isFirstTurn: plan.isFirstTurn,
    createDraftWorktree: plan.createDraftWorktree,
    rawCommand: plan.rawCommand,
    ciRepair: !!options?.ciRepair,
    editedResend: candidate.editedResend,
    approvedPlan: candidate.approvedPlan,
    intent: candidate.intent,
    queuedMessageId: options?.queuedMessageId,
    live: plan.live,
    queuedMonoMessage: plan.queuedMonoMessage,
    visibleText: plan.visibleText,
    visible: plan.visible,
    cards: plan.cards,
    pendingSwitch: plan.pendingSwitch,
  };
}

/**
 * Apply the optimistic turn to one session. Pure: the caller decides when the
 * commit is rendered, so the same transition can be deferred to an edited
 * resend acceptance.
 */
export function buildOptimisticSession(
  session: Session,
  turn: OptimisticTurn,
): Session {
  const draftRemoved = turn.draftBlock
    ? {
        ...session,
        blocks: session.blocks.filter(
          (block) => block.id !== turn.draftBlock?.id,
        ),
      }
    : session;
  const selected = turn.buildTarget
    ? withPlanBuildTarget(draftRemoved, turn.buildTarget)
    : draftRemoved;
  const titled = turn.isFirstTurn ? turn.titleSeed : selected.title;
  let next: Session = {
    ...selected,
    usageLimit: undefined,
    worktreePreparing: turn.createDraftWorktree
      ? true
      : selected.worktreePreparing,
    inboxCard:
      turn.rawCommand || turn.ciRepair ? session.inboxCard : undefined,
    noteCard: turn.rawCommand || turn.ciRepair ? session.noteCard : undefined,
    handoffCard:
      turn.rawCommand || turn.ciRepair ? session.handoffCard : undefined,
  };
  if (turn.editedResend) {
    next = turn.editedResend.replace(next);
  }
  if (turn.approvedPlan && turn.intent === "build") {
    next = {
      ...next,
      blocks: next.blocks.map((block) =>
        block.id === turn.approvedPlan?.id && block.role === "plan"
          ? {
              ...block,
              plan: {
                ...(block.plan ?? { status: "ready" as const }),
                status: "building" as const,
                approvedText: block.text,
              },
            }
          : block,
      ),
    };
  }
  if (turn.queuedMessageId) {
    next = dequeueQueuedMessage(next, turn.queuedMessageId);
  }
  if (!turn.live) {
    return {
      ...next,
      title: titled,
      pendingSwitch: undefined,
      busy: false,
      blocks: [
        ...next.blocks,
        ...(turn.queuedMonoMessage?.blockId
          ? []
          : [
              {
                id: crypto.randomUUID(),
                role: "user",
                text: turn.visibleText,
                ...(turn.visible.length > 0
                  ? { attachments: turn.visible }
                  : {}),
                ...turn.cards,
              } as Block,
            ]),
        {
          id: crypto.randomUUID(),
          role: "system",
          text: trNow("app.session.not_connected", {
            harness: next.harness,
          }),
          notice: "error",
        },
      ],
    };
  }
  if (turn.pendingSwitch) {
    const sealed = stopStreaming({
      ...next,
      title: titled,
      pendingSwitch: undefined,
    });
    const prepared = appendPreparingHandoff(
      sealed,
      turn.pendingSwitch.from,
      next.harness,
    );
    return turn.queuedMonoMessage
      ? acknowledgeMonoMessage(prepared, turn.queuedMonoMessage, {
          mode: "new-turn",
          text: turn.visibleText,
          attachments: turn.visible,
          cards: turn.cards,
        })
      : appendUser(prepared, turn.visibleText, turn.visible, turn.cards);
  }
  return turn.queuedMonoMessage
    ? acknowledgeMonoMessage(
        { ...next, title: titled },
        turn.queuedMonoMessage,
        {
          mode: "new-turn",
          text: turn.visibleText,
          attachments: turn.visible,
          cards: turn.cards,
        },
      )
    : appendUser(
        { ...next, title: titled },
        turn.visibleText,
        turn.visible,
        turn.cards,
      );
}

/**
 * Commit the optimistic turn synchronously, so the user message is on screen
 * before the provider call starts.
 */
export function commitOptimistic(input: {
  turn: OptimisticTurn;
  setSessions: Dispatch<SetStateAction<Session[]>>;
}): void {
  flushSync(() => {
    input.setSessions((prev) =>
      prev.map((session) =>
        session.id === input.turn.sessionId
          ? buildOptimisticSession(session, input.turn)
          : session,
      ),
    );
  });
}

/** Mark the session busy while the edited prompt is rewound. */
export function lockEditedResend(input: {
  sessionId: string;
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
}): void {
  const locked = input.sessionsRef.current.map((session) =>
    session.id === input.sessionId ? { ...session, busy: true } : session,
  );
  input.sessionsRef.current = locked;
  input.setSessions(locked);
}

/** Revert an edited-resend preparation inside the same synchronous boundary. */
export function restoreOptimisticSession(input: {
  sessionId: string;
  recovered: Session | undefined;
  setSessions: Dispatch<SetStateAction<Session[]>>;
}): void {
  flushSync(() => {
    input.setSessions((prev) =>
      prev.map((session) =>
        session.id === input.sessionId && input.recovered
          ? input.recovered
          : session,
      ),
    );
  });
}
