import {
  finishSessionTurn,
  notifyReviewChanged,
} from "../../../features/sessions/model/checkpoint";
import { sessionWorkCwd } from "../../../features/sessions/model/session";
import {
  chooseHandoffBrief,
  completeHandoff,
  isPreparingHandoff,
  shouldAskOutgoingAgent,
} from "../../../features/sessions/model/handoff";
import { requestOutgoingHandoff } from "../../../features/sessions/model/handoffTurn";
import { discoverOrchestrationSettings } from "../../../features/orchestration/model/orchestrationCatalog";
import { withOrchestrationProposal } from "../../../features/orchestration/model/orchestrationPlan";
import {
  forgetHarnessSession,
  generateHarnessBranchName,
  isLiveHarness,
  pickTextHarness,
} from "../../../integrations/harness";
import { pathKey } from "../../../shared/lib/paths";
import { currentWorkspace } from "../../model/submissionFacts";
import { createTurnEventRouter } from "./events";
import type { TurnEventRouter } from "./events";
import {
  createWorktree,
  namedWorktreeBranch,
  renameWorktreeBranch,
  temporaryWorktreeBranchName,
} from "./worktreeBridge";
import {
  isCurrent,
  type TurnContext,
  type TurnHandoff,
  type TurnRun,
} from "./turn";

/** Create the temporary checkout a new session starts in and name its branch. */
export async function prepareDraftWorktree(
  context: TurnContext,
): Promise<void> {
  const { input, run, ports } = context;
  const current = run.current;
  const tree = await createWorktree(
    current.cwd,
    temporaryWorktreeBranchName(),
    current.worktreeBase || "HEAD",
    false,
  );
  run.workCwd = tree.path;
  ports.workspacePins.current.set(
    input.sessionId,
    currentWorkspace(current.cwd),
  );
  if (run.proposalDraft)
    run.proposalDraft = { ...run.proposalDraft, checkoutCwd: tree.path };
  ports.setSessions((prev) =>
    prev.map((session) =>
      session.id === input.sessionId
        ? {
            ...session,
            worktreeCwd: tree.path,
            branch: tree.branch ?? undefined,
            workspaceMode: undefined,
            worktreeBase: undefined,
            worktreePreparing: undefined,
          }
        : session,
    ),
  );
  notifyReviewChanged(input.sessionId);

  const branchMessage =
    input.plan.harnessText ||
    input.attachments.map((file) => file.name).join(", ");
  void generateHarnessBranchName(
    pickTextHarness(current.harness),
    tree.path,
    branchMessage,
  )
    .then(async (fragment) => {
      const branch = fragment ? namedWorktreeBranch(fragment) : null;
      if (!branch) return;
      const renamed = await renameWorktreeBranch(
        current.cwd,
        tree.path,
        branch,
      );
      ports.setSessions((prev) =>
        prev.map((session) =>
          session.id === input.sessionId &&
          pathKey(sessionWorkCwd(session)) === pathKey(tree.path)
            ? { ...session, branch: renamed.branch ?? undefined }
            : session,
        ),
      );
    })
    .catch(() => undefined);
}

type HandoffResolution =
  | { kind: "ready"; wrap: TurnHandoff | null }
  | { kind: "cancelled" };

/** Ask the outgoing provider for a brief, then forget its session. */
export async function resolveHandoff(
  context: TurnContext,
): Promise<HandoffResolution> {
  const { input, run, ports } = context;
  const { plan } = input;
  let wrap: TurnHandoff | null = plan.handoffCard
    ? {
        from: plan.handoffCard.from,
        to: run.current.harness,
        text: plan.handoffCard.brief,
      }
    : plan.queuedHandoff;
  const pendingSwitch = plan.pendingSwitch;
  if (!pendingSwitch) return { kind: "ready", wrap };

  let agentText = "";
  if (
    shouldAskOutgoingAgent(run.current) &&
    isLiveHarness(pendingSwitch.from)
  ) {
    try {
      agentText = await requestOutgoingHandoff({
        harness: pendingSwitch.from,
        sessionId: input.sessionId,
        cwd: run.workCwd,
        model: pendingSwitch.fromModel,
        modelSettings: pendingSwitch.fromSettings,
        userRequest: input.text,
      });
    } catch {
      agentText = "";
    }
  }
  if (!isCurrent(input, run)) return { kind: "cancelled" };
  const latest = ports.sessionsRef.current.find(
    (session) => session.id === input.sessionId,
  );
  const brief = chooseHandoffBrief(agentText, latest ?? run.current, input.text);
  await forgetHarnessSession(pendingSwitch.from, input.sessionId);
  if (!isCurrent(input, run)) return { kind: "cancelled" };
  wrap = {
    from: pendingSwitch.from,
    to: run.current.harness,
    text: brief,
  };
  return { kind: "ready", wrap };
}

export async function finishCheckpoint(run: TurnRun): Promise<void> {
  if (!run.checkpointTurnId) return;
  await finishSessionTurn(run.sessionId, run.workCwd, {
    turnId: run.checkpointTurnId,
  });
}

/** Replace the proposal's provisional settings once discovery completes. */
export async function refreshProposalSettings(
  context: TurnContext,
): Promise<boolean> {
  const { input, run, ports } = context;
  if (!run.proposalDraft || !run.proposalId) return true;
  const settings = await discoverOrchestrationSettings();
  if (!isCurrent(input, run)) return false;
  run.proposalDraft = { ...run.proposalDraft, settings };
  const discovering = run.proposalDraft;
  const proposalId = run.proposalId;
  ports.setSessions((prev) =>
    prev.map((session) =>
      session.id === input.sessionId
        ? withOrchestrationProposal(session, proposalId, discovering)
        : session,
    ),
  );
  return true;
}

/** Mark a preparing handoff as ready as soon as the provider starts. */
export function revealPreparingHandoff(
  context: TurnContext,
  brief: string,
): void {
  const { input, ports } = context;
  ports.setSessions((prev) =>
    prev.map((session) => {
      if (session.id !== input.sessionId || !isPreparingHandoff(session))
        return session;
      return { ...completeHandoff(session, brief), busy: true };
    }),
  );
}

/** Build the event router for this run, keeping its closure inputs together. */
export function createSubmissionTurnEvents(
  context: TurnContext & {
    planEventKey: string;
    commitSubmittedTurn: () => void;
    revealHandoff: (brief: string) => void;
  },
): TurnEventRouter {
  const { input, run, ports, planEventKey } = context;
  return createTurnEventRouter({
    sessionId: input.sessionId,
    gen: run.gen,
    turnGen: ports.turnGen,
    state: run.state,
    proposalDraft: run.proposalDraft,
    intent: input.candidate.intent,
    planEventKey,
    editedResend: input.candidate.editedResend,
    wrapText: run.wrap?.text ?? null,
    workCwd: run.workCwd,
    onSettled: input.options?.onSettled,
    enqueueHarnessEvent: ports.enqueueHarnessEvent,
    revealHandoff: context.revealHandoff,
    nudgeOpenEditors: ports.helpers.nudgeOpenEditors,
    trackSessionEdits: ports.helpers.trackSessionEdits,
    commitSubmittedTurn: context.commitSubmittedTurn,
    sessionsRef: ports.sessionsRef,
    setSessions: ports.setSessions,
  });
}
