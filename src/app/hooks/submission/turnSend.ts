import { trNow } from "../../model/localeNow";
import type { Attachment, Session } from "../../../features/sessions/model/session";
import {
  canRewindHarnessLastTurn,
  forgetHarnessSession,
  rewindHarnessLastTurn,
  sendHarnessTurn,
} from "../../../integrations/harness";
import { isProviderFailureText } from "../../../features/sessions/model/plan";
import { completeOrRepairOrchestrationProposal } from "../../../features/orchestration/model/orchestrationPlan";
import { orchestrator } from "../../../features/orchestration/model/orchestration";
import {
  completeHandoff,
  consumeHandoff,
  isPreparingHandoff,
  wrapHandoffPrompt,
} from "../../../features/sessions/model/handoff";
import { inboxAskPrompt } from "../../../features/inbox/model/inboxAsk";
import { continuePrompt } from "../../../features/sessions/model/inFlight";
import { saveMonoRotation } from "../../../features/monos/model/monoRotation";
import { recordAgentContext } from "../../../features/monos/model/monoFiles";
import { splitNativeCommand } from "../../../integrations/harness/core/nativeCommands";
import { decorateAgentTurn } from "./agentPrompt";
import type { PreparedTurnPrompt } from "./agentPrompt";
import type { TurnEventRouter } from "./events";
import {
  isCurrent,
  type SubmissionTurnInput,
  type SubmissionTurnPorts,
  type TurnRun,
} from "./turn";

type TurnSendContext = {
  input: SubmissionTurnInput;
  run: TurnRun;
  ports: SubmissionTurnPorts;
  events: TurnEventRouter;
};

/**
 * Rewind the previous provider turn when this one edits it. Returns false when
 * a newer turn replaced this one while the rewind was in flight.
 */
export async function rewindEditedTurn(
  context: TurnSendContext,
): Promise<boolean> {
  const { input, run, ports, events } = context;
  const { candidate, plan } = input;
  if (
    candidate.editedResend &&
    canRewindHarnessLastTurn(run.current.harness)
  ) {
    try {
      await rewindHarnessLastTurn({
        harness: run.current.harness,
        sessionId: input.sessionId,
        cwd: run.workCwd,
        model: run.current.model,
        modelSettings: run.current.modelSettings,
        runtimeMode: run.current.runtimeMode,
        ephemeral: run.current.ephemeral === true,
        controlsAgents:
          plan.operatorAccess ||
          orchestrator.run(input.sessionId)?.status === "active",
        ...(candidate.editedProviderTurnId
          ? { providerTurnId: candidate.editedProviderTurnId }
          : {}),
        onEvent: (event) => {
          if (!isCurrent(input, run)) return;
          ports.enqueueHarnessEvent(input.sessionId, event);
        },
      });
    } catch (error) {
      ports.flushHarnessEvents();
      candidate.editedResend.reject();
      throw error;
    }
    candidate.editedResend.markProviderRewound();
    ports.flushHarnessEvents();
    if (!isCurrent(input, run)) {
      const latest = ports.sessionsRef.current.find(
        (session) => session.id === input.sessionId,
      );
      if (
        !latest ||
        (!latest.busy &&
          latest.providerSessionId === run.current.providerSessionId)
      ) {
        await forgetHarnessSession(run.current.harness, input.sessionId);
        if (latest) {
          const providerSessionId = run.current.providerSessionId;
          ports.setSessions((prev) =>
            prev.map((session) =>
              session.id === input.sessionId &&
              session.providerSessionId === providerSessionId
                ? { ...session, providerSessionId: undefined }
                : session,
            ),
          );
        }
      }
      events.recoverEditedResend();
      return false;
    }
  }
  return true;
}

export type TurnSender = (
  text: string,
  attachments?: Attachment[],
  skillIds?: string[],
) => Promise<void>;

/** Bind one prepared turn to the provider call and its routed events. */
export function createTurnSender(
  context: TurnSendContext & { prepared: PreparedTurnPrompt },
): TurnSender {
  const { input, run, events, prepared } = context;
  const { candidate, plan, options } = input;
  return (
    text,
    turnAttachments = prepared.attachments,
    turnSkillIds = prepared.skillIds,
  ) => {
    const command = plan.rawCommand ? splitNativeCommand(text) : null;
    return sendHarnessTurn({
      harness: run.current.harness,
      sessionId: input.sessionId,
      cwd: run.workCwd,
      model: run.current.model,
      modelSettings: run.current.modelSettings,
      runtimeMode: run.current.runtimeMode,
      ephemeral: run.current.ephemeral === true,
      intent: candidate.intent === "orchestrate" ? "plan" : candidate.intent,
      // A /operator user turn enables app access for this thread;
      // orchestration leads retain their separate control access.
      controlsAgents:
        plan.operatorAccess ||
        orchestrator.run(input.sessionId)?.status === "active",
      appAccess: plan.operatorAccess,
      text,
      ...(options?.context ? { context: options.context } : {}),
      attachments: turnAttachments,
      skillIds: turnSkillIds,
      ...(command ? { command } : {}),
      ...(candidate.editedResend
        ? { onAccepted: events.acceptEditedResend }
        : {}),
      onEvent: events.routeTurnEvent,
    });
  };
}

/**
 * Decorate and send the prepared turn, then finish its orchestration proposal
 * and consume the handoff only after the provider accepted it.
 */
export async function deliverPreparedTurn(
  context: TurnSendContext & {
    prepared: PreparedTurnPrompt;
    sendTurn: TurnSender;
  },
): Promise<void> {
  const { input, run, ports, events, prepared, sendTurn } = context;
  const { plan } = input;

  let sendText = orchestrator.prompt(
    input.sessionId,
    inboxAskPrompt(
      plan.rawCommand ? undefined : run.current.inboxAsk,
      run.wrap && !plan.rawCommand
        ? wrapHandoffPrompt(
            run.wrap.text,
            run.wrap.from,
            prepared.turnPrompt.trim() || continuePrompt(),
            prepared.earlier,
          )
        : prepared.turnPrompt,
    ),
  );
  // OpenCode's interrupt claims wakes recorded before it, so a prompt
  // admitted mid-stop stays parked. Send only after the abort lands.
  const settling = ports.stopSettlingRef.current.get(input.sessionId);
  if (settling) await settling.catch(() => undefined);
  if (!isCurrent(input, run)) return;
  if (input.monoRotation) {
    await forgetHarnessSession(run.current.harness, input.sessionId);
    const fresh = (session: Session): Session =>
      session.id === input.sessionId
        ? {
            ...session,
            providerSessionId: undefined,
            context: undefined,
          }
        : session;
    run.current = fresh(run.current);
    ports.sessionsRef.current = ports.sessionsRef.current.map(fresh);
    ports.setSessions((prev) => prev.map(fresh));
    saveMonoRotation(input.sessionId, input.monoRotation.rotation);
  }
  const decorated = await decorateAgentTurn({
    sessionId: input.sessionId,
    current: run.current,
    plan,
    monoRotation: input.monoRotation,
    sendText,
  });
  sendText = decorated.sendText;
  await sendTurn(sendText);
  if (decorated.agentFiles) {
    recordAgentContext(
      input.sessionId,
      ports.sessionsRef.current.find(
        (session) => session.id === input.sessionId,
      )?.providerSessionId ?? run.current.providerSessionId,
      decorated.handedFiles ?? decorated.agentFiles,
    );
  }
  events.acceptEditedResend();
  if (run.proposalDraft && !run.state.providerFailureSeen) {
    run.completedProposal = await completeOrRepairOrchestrationProposal(
      run.proposalDraft,
      run.state.nativeProposalText || run.state.proposalText,
      async (repairPrompt) => {
        run.state.proposalText = "";
        run.state.nativeProposalText = "";
        await sendTurn(repairPrompt, []);
        if (run.state.providerFailureSeen)
          throw new Error(
            run.state.controlOutcome.error ??
              trNow("app.gate.proposal.repair_failed"),
          );
        return run.state.nativeProposalText || run.state.proposalText;
      },
      () =>
        isCurrent(input, run) &&
        !isProviderFailureText(
          run.state.nativeProposalText || run.state.proposalText,
        ),
    );
  }
  if (!isCurrent(input, run)) return;
  if (run.wrap) {
    // Settle the ref too: the flush in `finally` rebuilds sessions from it,
    // and a stale ref would drop the consumed flag and resend the recap with
    // every later turn.
    const wrapText = run.wrap.text;
    ports.sessionsRef.current = ports.sessionsRef.current.map((session) => {
      if (session.id !== input.sessionId) return session;
      const ready = isPreparingHandoff(session)
        ? completeHandoff(session, wrapText)
        : session;
      // A command owns its arguments; deliver the recap with the next chat
      // prompt.
      return plan.rawCommand ? ready : consumeHandoff(ready);
    });
    ports.setSessions(ports.sessionsRef.current);
  }
  run.buildSucceeded = true;
}
