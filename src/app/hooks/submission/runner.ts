import { planTurnKey } from "../../../features/sessions/model/plan";
import {
  beginSessionTurn,
} from "../../../features/sessions/model/checkpoint";
import { sessionEditPaths } from "../../../features/sessions/model/checkpointEdits";
import { orchestrator } from "../../../features/orchestration/model/orchestration";
import { launchTitleGeneration } from "./title";
import type { TurnEventRouter } from "./events";
import { finalizeTurn, reportTurnCrash, settleTurn } from "./result";
import { agentNotesPrompt, prepareTurnPrompt } from "./agentPrompt";
import { beginSubmissionTurn, isCurrent } from "./turn";
import {
  createSubmissionTurnEvents,
  finishCheckpoint,
  prepareDraftWorktree,
  refreshProposalSettings,
  resolveHandoff,
  revealPreparingHandoff,
} from "./turnSetup";
import {
  createTurnSender,
  deliverPreparedTurn,
  rewindEditedTurn,
} from "./turnSend";
import type {
  SubmissionTurnInput,
  TurnContext,
} from "./turn";

export type { SubmissionTurnInput, SubmissionTurnPorts } from "./turn";
export { agentNotesPrompt };

/**
 * Take a prepared submission from the optimistic commit through the provider
 * turn. The acceptance is already decided; this only starts the workspace and
 * streaming work and reports through `onSettled` when it is done.
 */
export function startSubmissionTurn(input: SubmissionTurnInput): void {
  const started = beginSubmissionTurn(input);
  if (!started) return;
  launchTurnRun({
    input,
    run: started.run,
    ports: input.ports,
    commitSubmittedTurn: started.commitSubmittedTurn,
  });
}

function launchTurnRun(
  context: TurnContext & { commitSubmittedTurn: () => void },
): void {
  const { input, run, ports, commitSubmittedTurn } = context;
  void (async () => {
    try {
      await executeTurn({ input, run, ports, commitSubmittedTurn });
    } catch (error: unknown) {
      reportTurnCrash({
        sessionId: input.sessionId,
        gen: run.gen,
        turnGen: ports.turnGen,
        setSessions: ports.setSessions,
        enqueueHarnessEvent: ports.enqueueHarnessEvent,
        flushHarnessEvents: ports.flushHarnessEvents,
        state: run.state,
        proposalId: run.proposalId,
        proposalDraft: run.proposalDraft,
        error,
      });
    } finally {
      settleTurn({
        sessionId: input.sessionId,
        gen: run.gen,
        turnGen: ports.turnGen,
        editedResend: input.candidate.editedResend,
        editedResends: ports.editedResends,
        state: run.state,
        onSettled: input.options?.onSettled,
      });
    }
  })();
}

/** Run one turn in order: checkout, title, proposal, handoff, checkpoint, body. */
async function executeTurn(
  context: TurnContext & { commitSubmittedTurn: () => void },
): Promise<void> {
  const { input, run, ports, commitSubmittedTurn } = context;
  const { plan, options } = input;

  run.workCwd = plan.initialWorkCwd;
  if (plan.createDraftWorktree) {
    await prepareDraftWorktree({ input, run, ports });
  }
  launchTitleGeneration({
    sessionId: input.sessionId,
    harness: run.current.harness,
    live: plan.live,
    isFirstTurn: plan.isFirstTurn,
    placeholderTitle: plan.placeholderTitle,
    titleSeed: plan.titleSeed,
    refreshTitle: options?.refreshTitle,
    harnessText: plan.harnessText,
    attachments: input.attachments,
    gen: run.gen,
    turnGen: ports.turnGen,
    setSessions: ports.setSessions,
    workCwd: run.workCwd,
  });
  if (!isCurrent(input, run)) return;
  if (!(await refreshProposalSettings({ input, run, ports }))) return;

  const handoff = await resolveHandoff({ input, run, ports });
  if (handoff.kind === "cancelled") return;
  run.wrap = handoff.wrap;

  const revealHandoff = (brief: string) =>
    revealPreparingHandoff({ input, run, ports }, brief);
  run.planEventKey = planTurnKey(run.gen);
  const events = createSubmissionTurnEvents({
    input,
    run,
    ports,
    planEventKey: run.planEventKey,
    commitSubmittedTurn,
    revealHandoff,
  });
  run.events = events;

  run.checkpointTurnId =
    !run.current.inboxAsk && !orchestrator.forSession(input.sessionId)
      ? await beginSessionTurn(
          input.sessionId,
          run.workCwd,
          sessionEditPaths(run.current.blocks),
        )
      : undefined;
  if (!isCurrent(input, run)) {
    if (run.checkpointTurnId) {
      await finishCheckpoint(run);
    }
    return;
  }

  try {
    await runTurnBody({ input, run, ports, events });
  } catch (error: unknown) {
    run.events?.recoverEditedResend();
    if (!isCurrent(input, run)) return;
    if (run.wrap) revealHandoff(run.wrap.text);
    const message =
      error instanceof Error
        ? error.message
        : String(error) || `${run.current.harness} adapter failed`;
    run.state.controlOutcome.error = message;
    if (!run.state.providerFailureSeen) {
      ports.enqueueHarnessEvent(input.sessionId, {
        type: "session.error",
        message,
      });
    }
    run.state.providerFailureSeen = true;
  } finally {
    run.state.controlOutcome = await finalizeTurn({
      sessionId: input.sessionId,
      gen: run.gen,
      turnGen: ports.turnGen,
      sessionsRef: ports.sessionsRef,
      setSessions: ports.setSessions,
      activeSessionIdRef: ports.activeSessionIdRef,
      switchingWorktrees: ports.switchingWorktrees,
      current: run.current,
      workCwd: run.workCwd,
      checkpointTurnId: run.checkpointTurnId,
      buildSucceeded: run.buildSucceeded,
      completedProposal: run.completedProposal,
      proposalDraft: run.proposalDraft,
      proposalId: run.proposalId,
      intent: input.candidate.intent,
      approvedPlan: input.candidate.approvedPlan,
      rawCommand: input.plan.rawCommand,
      planEventKey: run.planEventKey,
      state: run.state,
      flushHarnessEvents: ports.flushHarnessEvents,
      nudgeWorkspace: ports.helpers.nudgeWorkspace,
    });
  }
}

/** Prepare, rewind when editing, then send and settle the accepted turn. */
async function runTurnBody(
  context: TurnContext & { events: TurnEventRouter },
): Promise<void> {
  const { input, run, ports, events } = context;
  const prepared = await prepareTurnPrompt(input, run);
  if (!(await rewindEditedTurn({ input, run, ports, events }))) return;
  const sendTurn = createTurnSender({ input, run, ports, events, prepared });
  await deliverPreparedTurn({ input, run, ports, events, prepared, sendTurn });
}
