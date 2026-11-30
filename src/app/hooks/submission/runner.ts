import type { Dispatch, RefObject, SetStateAction } from "react";
import { invoke } from "../../../platform/tauri/invoke";
import { trNow } from "../../model/localeNow";
import type { SubmitOptions } from "../../model/submission";
import type { SubmissionCandidate, SessionSubmitDeps, SubmissionPlan } from "./types";
import type { HarnessEventQueue } from "../../model/harnessFlush";
import type {
  Attachment,
  HarnessId,
  Session,
} from "../../../features/sessions/model/session";
import type { EditedResendCoordinator } from "../../../features/sessions/model/editLastTurn";
import type { OrchestrationProposal } from "../../../features/orchestration/model/orchestrationPlan";
import type { MonoRotation } from "../../../features/monos/model/monoRotation";
import {
  cancelHarnessTurn,
  canRewindHarnessLastTurn,
  forgetHarnessSession,
  generateHarnessBranchName,
  isLiveHarness,
  pickTextHarness,
  rewindHarnessLastTurn,
  sendHarnessTurn,
} from "../../../integrations/harness";
import {
  buildPlanPrompt,
  isProviderFailureText,
  planTurnKey,
  planTurnPrompt,
} from "../../../features/sessions/model/plan";
import { prepareAttachments } from "../../../features/sessions/model/attachments";
import {
  beginSessionTurn,
  finishSessionTurn,
  notifyReviewChanged,
} from "../../../features/sessions/model/checkpoint";
import { sessionEditPaths } from "../../../features/sessions/model/checkpointEdits";
import {
  chooseHandoffBrief,
  completeHandoff,
  consumeHandoff,
  isPreparingHandoff,
  shouldAskOutgoingAgent,
  userMessagesAfterHandoff,
  wrapHandoffPrompt,
} from "../../../features/sessions/model/handoff";
import { requestOutgoingHandoff } from "../../../features/sessions/model/handoffTurn";
import { inboxAskPrompt } from "../../../features/inbox/model/inboxAsk";
import { continuePrompt } from "../../../features/sessions/model/inFlight";
import { preparePrompt } from "../../../features/sessions/model/promptPreparation";
import { sessionWorkCwd } from "../../../features/sessions/model/session";
import { loadAgentNotesEnabled } from "../../../features/settings/model/prefs";
import { splitNativeCommand } from "../../../integrations/harness/core/nativeCommands";
import {
  createWorktree,
  namedWorktreeBranch,
  renameWorktreeBranch,
  temporaryWorktreeBranchName,
} from "../../../features/source-control/model/worktrees";
import { orchestrator, shellPath } from "../../../features/orchestration/model/orchestration";
import { discoverOrchestrationSettings } from "../../../features/orchestration/model/orchestrationCatalog";
import {
  completeOrRepairOrchestrationProposal,
  orchestrationPlanningPrompt,
  orchestrationRepairPrompt,
  withOrchestrationProposal,
} from "../../../features/orchestration/model/orchestrationPlan";
import { looksLikeProject } from "../../../features/projects/model/recents";
import { enableNotesAccess } from "../../../features/notes/data/notesAccess";
import { habitPostsContext, unseenHabitPosts } from "../../../features/monos/model/monoHabits";
import { monoForSession, monoLook } from "../../../features/monos/model/mono";
import {
  MONO_PROMPT_VERSION,
  loadMonoFiles,
  monoContext,
  monoTurn,
  planAgentContext,
  recordAgentContext,
} from "../../../features/monos/model/monoFiles";
import { saveMonoRotation } from "../../../features/monos/model/monoRotation";
import { pathKey } from "../../../shared/lib/paths";
import { currentWorkspace } from "../../model/submissionFacts";
import { settleOfflineTurn } from "./gate";
import { buildProposalDraft, insertProposalDraft } from "./plan";
import {
  buildOptimisticTurn,
  commitOptimistic,
  lockEditedResend,
} from "./optimistic";
import { launchTitleGeneration } from "./title";
import { createTurnEventRouter } from "./events";
import type { TurnEventRouter, TurnEventState } from "./events";
import {
  finalizeTurn,
  reportTurnCrash,
  settleTurn,
} from "./result";

export type SubmissionTurnPorts = {
  sessionsRef: RefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  activeSessionIdRef: RefObject<string | undefined>;
  switchingWorktrees: RefObject<Map<string, string>>;
  turnGen: RefObject<Map<string, number>>;
  stopSettlingRef: RefObject<Map<string, Promise<unknown>>>;
  workspacePins: RefObject<Map<string, string>>;
  enqueueHarnessEvent: HarnessEventQueue["enqueue"];
  flushHarnessEvents: HarnessEventQueue["flush"];
  dismissNoticesForContinuedSession: (sessionId: string) => void;
  editedResends: EditedResendCoordinator;
  helpers: SessionSubmitDeps["helpers"];
};

export type SubmissionTurnInput = {
  sessionId: string;
  text: string;
  attachments: Attachment[];
  options: SubmitOptions | undefined;
  candidate: SubmissionCandidate;
  plan: SubmissionPlan;
  monoRotation:
    | { rotation: MonoRotation; brief: (sessionId: string) => string }
    | undefined;
  ports: SubmissionTurnPorts;
};

type TurnHandoff = { from: HarnessId; to: HarnessId; text: string };

type TurnRun = {
  sessionId: string;
  gen: number;
  current: Session;
  workCwd: string;
  wrap: TurnHandoff | null;
  proposalId: string | undefined;
  proposalDraft: OrchestrationProposal | undefined;
  checkpointTurnId: string | undefined;
  buildSucceeded: boolean;
  completedProposal: OrchestrationProposal | undefined;
  planEventKey: string;
  state: TurnEventState;
  events: TurnEventRouter | undefined;
};

type TurnContext = {
  input: SubmissionTurnInput;
  run: TurnRun;
  ports: SubmissionTurnPorts;
};

/**
 * One short line of system context for opt-in, read-only Notes access. No note
 * body or title ever enters the prompt; the agent fetches what it needs.
 */
export function agentNotesPrompt(): string | null {
  if (!loadAgentNotesEnabled()) return null;
  return "<kernelcode_notes>Notes access is on. Use the KernelCode CLI `notes list` and `notes read <id>` to read notes from this project and notes with no project; notes from other projects are not available. Read-only: no note bodies are included here.</kernelcode_notes>";
}

function isCurrent(input: SubmissionTurnInput, run: TurnRun): boolean {
  return input.ports.turnGen.current.get(input.sessionId) === run.gen;
}

/**
 * Take a prepared submission from the optimistic commit through the provider
 * turn. The acceptance is already decided; this only starts the workspace and
 * streaming work and reports through `onSettled` when it is done.
 */
export function startSubmissionTurn(input: SubmissionTurnInput): void {
  const { candidate, plan, ports, sessionId } = input;
  const { editedResend, intent } = candidate;
  const gen = (ports.turnGen.current.get(sessionId) ?? 0) + 1;
  ports.turnGen.current.set(sessionId, gen);

  const proposalId =
    intent === "orchestrate" ? crypto.randomUUID() : undefined;
  const proposalDraft: OrchestrationProposal | undefined = proposalId
    ? buildProposalDraft({
        proposalId,
        sessionId,
        session: candidate.current,
        checkoutCwd: plan.initialWorkCwd,
        request: plan.harnessText,
      })
    : undefined;

  if (plan.pendingSwitch && candidate.current.busy) {
    void cancelHarnessTurn(plan.pendingSwitch.from, sessionId);
  }

  ports.dismissNoticesForContinuedSession(sessionId);
  const optimisticTurn = buildOptimisticTurn({
    sessionId,
    candidate,
    plan,
    options: input.options,
  });
  const commitSubmittedTurn = () =>
    commitOptimistic({ turn: optimisticTurn, setSessions: ports.setSessions });
  if (!input.options?.resendEdited) {
    commitSubmittedTurn();
  }

  if (!plan.live) {
    settleOfflineTurn({
      sessionId,
      pendingSwitch: plan.pendingSwitch,
      editedResend,
      onSettled: input.options?.onSettled,
    });
    return;
  }
  if (editedResend && canRewindHarnessLastTurn(candidate.current.harness)) {
    ports.editedResends.start(sessionId);
    lockEditedResend({
      sessionId,
      sessionsRef: ports.sessionsRef,
      setSessions: ports.setSessions,
    });
  }
  if (proposalId && proposalDraft) {
    insertProposalDraft({
      sessionId,
      proposalId,
      draft: proposalDraft,
      setSessions: ports.setSessions,
    });
  }

  const run: TurnRun = {
    sessionId,
    gen,
    current: candidate.current,
    workCwd: plan.initialWorkCwd,
    wrap: null,
    proposalId,
    proposalDraft,
    checkpointTurnId: undefined,
    buildSucceeded: false,
    completedProposal: undefined,
    planEventKey: "",
    state: {
      controlText: "",
      controlOutcome: {
        status: "failed",
        text: "",
        error: trNow("app.gate.turn.failed"),
      },
      proposalText: "",
      nativeProposalText: "",
      nativePlanSeen: false,
      providerFailureSeen: false,
    },
    events: undefined,
  };
  launchTurnRun({ input, run, ports, commitSubmittedTurn });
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
  if (run.proposalDraft && run.proposalId) {
    const settings = await discoverOrchestrationSettings();
    if (!isCurrent(input, run)) return;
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
  }

  const handoff = await resolveHandoff({ input, run, ports });
  if (handoff.kind === "cancelled") return;
  run.wrap = handoff.wrap;

  const revealHandoff = (brief: string) => {
    ports.setSessions((prev) =>
      prev.map((session) => {
        if (session.id !== input.sessionId || !isPreparingHandoff(session))
          return session;
        return { ...completeHandoff(session, brief), busy: true };
      }),
    );
  };

  run.planEventKey = planTurnKey(run.gen);
  const events = createTurnEventRouter({
    sessionId: input.sessionId,
    gen: run.gen,
    turnGen: ports.turnGen,
    state: run.state,
    proposalDraft: run.proposalDraft,
    intent: input.candidate.intent,
    planEventKey: run.planEventKey,
    editedResend: input.candidate.editedResend,
    wrapText: run.wrap?.text ?? null,
    workCwd: run.workCwd,
    onSettled: options?.onSettled,
    enqueueHarnessEvent: ports.enqueueHarnessEvent,
    revealHandoff,
    nudgeOpenEditors: ports.helpers.nudgeOpenEditors,
    trackSessionEdits: ports.helpers.trackSessionEdits,
    commitSubmittedTurn,
    sessionsRef: ports.sessionsRef,
    setSessions: ports.setSessions,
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

async function prepareDraftWorktree(context: TurnContext): Promise<void> {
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

async function resolveHandoff(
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

async function finishCheckpoint(run: TurnRun): Promise<void> {
  if (!run.checkpointTurnId) return;
  await finishSessionTurn(run.sessionId, run.workCwd, {
    turnId: run.checkpointTurnId,
  });
}

type AgentTurnContext = {
  sendText: string;
  agentFiles: Awaited<ReturnType<typeof loadMonoFiles>> | undefined;
  handedFiles: Awaited<ReturnType<typeof loadMonoFiles>> | undefined;
};

/**
 * Add the Mono's identity, memory, habits and app access ahead of the user's
 * message. The returned files are recorded only after the provider accepts
 * the turn.
 */
async function decorateAgentTurn(context: {
  sessionId: string;
  current: Session;
  plan: SubmissionPlan;
  monoRotation: SubmissionTurnInput["monoRotation"];
  sendText: string;
}): Promise<AgentTurnContext> {
  const { sessionId, current, plan } = context;
  let sendText = context.sendText;
  // The agent's soul and memory live in its folder. A native session is
  // handed them once, and memory again only when it changes.
  const monoRecord = plan.mono ? monoForSession(sessionId) : undefined;
  const agentLook = monoRecord ? monoLook(monoRecord) : undefined;
  const agentFiles = monoRecord
    ? await loadMonoFiles(monoRecord.id).catch(() => undefined)
    : undefined;
  // Who it is counts as part of its soul: a rename or a change to its
  // projects is handed over too, and so is a change to the fixed rules.
  const handedFiles =
    agentFiles &&
    agentLook && {
      ...agentFiles,
      soulHash: `${agentFiles.soulHash}:${agentLook.name}:${agentLook.projects
        .map((project) => project.path)
        .join("|")}:${MONO_PROMPT_VERSION}`,
    };
  const agentPlan = handedFiles
    ? planAgentContext(sessionId, current.providerSessionId, handedFiles)
    : undefined;
  const handAgent = agentPlan ? agentPlan.soul : plan.monoFirstTurn;
  // What the app adds to the user's message rather than them.
  const appContext: string[] = [];
  if (context.monoRotation) {
    appContext.push(context.monoRotation.brief(sessionId));
  }
  // Habit posts land in the chat outside any turn, so the Mono's session has
  // not seen them; the next message carries them once.
  const habitPosts = plan.mono ? unseenHabitPosts(current.blocks) : [];
  if (habitPosts.length) {
    appContext.push(habitPostsContext(habitPosts));
  }
  if (
    agentFiles &&
    agentLook &&
    agentPlan &&
    (agentPlan.soul || agentPlan.memory)
  ) {
    appContext.push(monoContext(agentLook, agentFiles, agentPlan));
  }
  // Opt-in, read-only notes: one short line, never a note body.
  const notesPrompt = agentNotesPrompt();
  if (notesPrompt) appContext.push(notesPrompt);
  // The toggle may have been armed before this session had a project; the
  // grant is attempted here too, where cwd is known and fresh.
  if (notesPrompt && looksLikeProject(current.cwd)) {
    void enableNotesAccess(sessionId, current.cwd).catch(() => undefined);
  }
  if (plan.operatorCommand.matched || handAgent) {
    const cli = `${shellPath(await invoke<string>("app_cli_path"))} app`;
    appContext.push(
      `<kernelcode_app>\n${handAgent ? "App access is always enabled in this thread." : "The user's Operator command enables app access in this thread, including later turns without the command."} You can start sessions, list and create project worktrees, choose a new session's checkout, read, continue, stop, archive or delete other project sessions, save unsent drafts, organize session folders, and read or write saved notes through its local CLI. Run \`${cli} --help\` when you need the exact commands and JSON fields. When reading another session, start with its latest two or three user/assistant exchanges. Request older exchanges with nextBefore or a larger excerpt only if needed. The CLI uses a session credential already in your environment; never print it. New sessions inherit this session's permission mode unless runtimeMode is set explicitly. For a new session with a draft, call sessions.start with its prompt and draft:true; do not submit a seed prompt. Sessions you start appear in the user's sidebar under this session without opening; the user opens them when they want. Only set placement right or down, or reveal:true, when the user asks to see a session open or side by side. The returned ID can be used as besideSessionId to split its pane again or moved into a folder immediately. A normal sessions.start submits its prompt but returns after acceptance, so do not wait for that agent to finish before organizing it.\n</kernelcode_app>`,
    );
  }
  // A Mono reads who it is ahead of the message, so it never takes it for
  // something the user pasted. A command must stay first.
  if (plan.mono && !plan.rawCommand) sendText = monoTurn(sendText, appContext);
  else if (appContext.length)
    sendText += `\n\n${appContext.join("\n\n")}`;
  return { sendText, agentFiles, handedFiles };
}

async function runTurnBody(context: {
  input: SubmissionTurnInput;
  run: TurnRun;
  ports: SubmissionTurnPorts;
  events: TurnEventRouter;
}): Promise<void> {
  const { input, run, ports, events } = context;
  const { candidate, plan, options } = input;

  const preparedAttachments = await prepareAttachments(input.attachments);
  const preparedPrompt =
    candidate.intent === "build" && candidate.approvedPlan
      ? {
          text: buildPlanPrompt(candidate.approvedPlan.text),
          skillIds: [] as string[],
        }
      : await preparePrompt(plan.harnessText, {
          harness: run.current.harness,
          sessionId: input.sessionId,
          cwd: run.workCwd,
        });
  const prompt = preparedPrompt.text;
  const skillIds = preparedPrompt.skillIds;
  const turnPrompt = run.proposalDraft
    ? options?.orchestrationRetry?.response
      ? orchestrationRepairPrompt({
          ...run.proposalDraft,
          error: options.orchestrationRetry.error,
          response: options.orchestrationRetry.response,
        })
      : orchestrationPlanningPrompt(
          prompt,
          run.proposalDraft.settings,
          run.proposalDraft.checkoutCwd ?? run.proposalDraft.cwd,
        )
    : candidate.intent === "plan" && !plan.rawCommand
      ? planTurnPrompt(prompt)
      : prompt;
  const earlier = plan.queuedHandoff
    ? userMessagesAfterHandoff(run.current)
    : [];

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
      return;
    }
  }

  const sendTurn = (
    text: string,
    turnAttachments = preparedAttachments,
    turnSkillIds = skillIds,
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

  let sendText = orchestrator.prompt(
    input.sessionId,
    inboxAskPrompt(
      plan.rawCommand ? undefined : run.current.inboxAsk,
      run.wrap && !plan.rawCommand
        ? wrapHandoffPrompt(
            run.wrap.text,
            run.wrap.from,
            turnPrompt.trim() || continuePrompt(),
            earlier,
          )
        : turnPrompt,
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
