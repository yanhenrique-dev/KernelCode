import {
  useCallback,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";
import { invoke } from "../../platform/tauri/invoke";
import type { EditedResendCoordinator } from "../../features/sessions/model/editLastTurn";
import type { HarnessEventQueue } from "../model/harnessFlush";
import { trNow } from "../model/localeNow";
import type { Submit, SubmitOptions } from "../model/submission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import type {
  Attachment,
  Block,
  Session,
} from "../../features/sessions/model/session";
import type { HarnessEvent } from "../../integrations/harness";
import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import type { OrchestrationProposal } from "../../features/orchestration/model/orchestrationPlan";
import { synchronizeProjectLocation } from "../../features/projects/data/projectLocation";
import { useWorkspaceNavigation } from "./useWorkspaceNavigation";
import {
  currentWorkspace,
  lastAssistantTextInTurn,
  turnNeedsNoResponseNotice,
  userTurnCards,
  withPlanBuildTarget,
  withPlanStatus,
} from "../model/submissionFacts";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";
import { remoteSessionActions } from "../../features/connections/model/remoteSessionActions";
import { nudgeWatchedFiles } from "../../features/files/model/fileWatch";
import { inboxAskPrompt } from "../../features/inbox/model/inboxAsk";
import { isMonoSession, monoForSession, monoLook } from "../../features/monos/model/mono";
import { MONO_PROMPT_VERSION, loadMonoFiles, monoContext, monoTurn, planAgentContext, recordAgentContext } from "../../features/monos/model/monoFiles";
import { habitPostsContext, isHabitRun, unseenHabitPosts } from "../../features/monos/model/monoHabits";
import { acknowledgeMonoMessage, enqueueMonoMessage } from "../../features/monos/model/monoMessaging";
import { loadMonoRotation, planRotation, rotationReason, saveMonoRotation } from "../../features/monos/model/monoRotation";
import { composeNoteMessage } from "../../features/notes";
import { enableNotesAccess } from "../../features/notes/data/notesAccess";
import { announceSessionFinished } from "../../features/notifications/data/notifications";
import { orchestrator, shellPath } from "../../features/orchestration/model/orchestration";
import { discoverOrchestrationSettings } from "../../features/orchestration/model/orchestrationCatalog";
import { completeOrRepairOrchestrationProposal, completeOrchestrationProposal, orchestrationPlanningPrompt, orchestrationRepairPrompt, proposalBlock, withOrchestrationProposal } from "../../features/orchestration/model/orchestrationPlan";
import { looksLikeProject } from "../../features/projects/model/recents";
import { upsertSession } from "../../features/sessions/data/sessionStore";
import { displayAttachments, prepareAttachments } from "../../features/sessions/model/attachments";
import { beginSessionTurn, finishSessionTurn, flushSessionCheckpoint, notifyReviewChanged } from "../../features/sessions/model/checkpoint";
import { sessionEditPaths } from "../../features/sessions/model/checkpointEdits";
import { createEditedResendAttempt } from "../../features/sessions/model/editLastTurn";
import { appendPreparingHandoff, chooseHandoffBrief, completeHandoff, consumeHandoff, handoffTurnCard, isPreparingHandoff, pendingComposerSwitch, pendingHandoff, shouldAskOutgoingAgent, userMessagesAfterHandoff, wrapHandoffPrompt } from "../../features/sessions/model/handoff";
import { requestOutgoingHandoff } from "../../features/sessions/model/handoffTurn";
import { continuePrompt } from "../../features/sessions/model/inFlight";
import { canSteerQueuedHead, dequeueQueuedMessage, queuedMessageForSubmit } from "../../features/sessions/model/messageQueue";
import { resolveModel, saveRecentModelChoice } from "../../features/sessions/model/models";
import { consumeOperatorCommand, operatorEnabledInThread } from "../../features/sessions/model/operatorCommand";
import { buildPlanPrompt, isProviderFailureText, planTurnKey, planTurnPrompt } from "../../features/sessions/model/plan";
import { preparePrompt } from "../../features/sessions/model/promptPreparation";
import { deliverQueuedFollowUp } from "../../features/sessions/model/queuedFollowUp";
import { SECOND_OPINION_TITLE } from "../../features/sessions/model/secondOpinion";
import { HARNESS_LABEL, canReplaceSessionTitle, formatSessionTitle, sessionWorkCwd, titleFromPrompt } from "../../features/sessions/model/session";
import { shouldGenerateSessionTitle } from "../../features/sessions/model/sessionTitle";
import { resolveLinkedWorkItem } from "../../features/sessions/data/sessionWorkItem";
import { loadAgentNotesEnabled } from "../../features/settings/model/prefs";
import { loadFollowUpBehavior } from "../../features/settings/model/settings";
import { isNativeCommandPrompt } from "../../features/skills/model/skills";
import { splitNativeCommand } from "../../integrations/harness/core/nativeCommands";
import { createWorktree, detachSessionWorktree, namedWorktreeBranch, renameWorktreeBranch, temporaryWorktreeBranchName, worktreeDeletedExternally } from "../../features/source-control/model/worktrees";
import { appendSteerUser, appendUser, applyHarnessEvent, canQueueHarnessTurn, canRewindHarnessLastTurn, canSteerHarness, queueHarnessTurn, cancelHarnessTurn, forgetHarnessSession, generateHarnessBranchName, generateHarnessTitle, isLiveHarness, pickTextHarness, promoteLastAssistantToPlan, rewindHarnessLastTurn, sendHarnessTurn, steerHarnessTurn, stopHarnessSession, stopStreaming } from "../../integrations/harness";
import { notifyGitChanged } from "../../platform/tauri/fs";
import { isEqualOrInside, pathKey } from "../../shared/lib/paths";
import { submitAfterProjectSync } from "../model/submissionAcceptance";

/**
 * One short line of system context for opt-in, read-only Notes access. No note
 * body or title ever enters the prompt; the agent fetches what it needs.
 */
export function agentNotesPrompt(): string | null {
  if (!loadAgentNotesEnabled()) return null;
  return "<kernelcode_notes>Notes access is on. Use the KernelCode CLI `notes list` and `notes read <id>` to read notes from this project and notes with no project; notes from other projects are not available. Read-only: no note bodies are included here.</kernelcode_notes>";
}

export type SessionSubmitDeps = {
  state: {
    sessionsRef: RefObject<Session[]>;
    setSessions: Dispatch<SetStateAction<Session[]>>;
  };
  refs: {
    activeSessionIdRef: RefObject<string | undefined>;
    removingSessionIds: RefObject<Set<string>>;
    removingWorktreePaths: RefObject<Set<string>>;
    switchingWorktrees: RefObject<Map<string, string>>;
    stopSettlingRef: RefObject<Map<string, Promise<unknown>>>;
    turnGen: RefObject<Map<string, number>>;
    projectLocationSyncs: RefObject<
      Map<string, ReturnType<typeof synchronizeProjectLocation>>
    >;
  };
  flows: {
    applyProjectLocationChange: (from: string, to: string) => Promise<void>;
    dismissNoticesForContinuedSession: (sessionId: string) => void;
    enqueueHarnessEvent: HarnessEventQueue["enqueue"];
    flushHarnessEvents: HarnessEventQueue["flush"];
    submitAfterProjectSyncRef: RefObject<Submit>;
  };
  editing: { editedResends: EditedResendCoordinator };
  workspace: {
    workspaceNavigation: ReturnType<typeof useWorkspaceNavigation>;
    workspacePins: RefObject<Map<string, string>>;
  };
  helpers: {
    trackSessionEdits: (
      sessionId: string,
      cwd: string,
      event: HarnessEvent,
    ) => void;
    nudgeWorkspace: (cwd?: string) => void;
    nudgeOpenEditors: (event: HarnessEvent, cwd: string) => void;
  };
};

/**
 * Submits a turn to a session's provider.
 *
 * The flow covers remote sessions, the managed approval path, draft and
 * attachment preparation, plan and orchestration turns, Mono context and the
 * queued-message handoff. Workspace state it needs arrives through grouped
 * ports; provider and model helpers are imported directly.
 */
export function useSessionSubmit(deps: SessionSubmitDeps) {
  const depsRef = useRef(deps);
  depsRef.current = deps;

  const submitSession = useCallback(
    (
      sessionId: string,
      text: string,
      attachments: Attachment[] = [],
      options?: SubmitOptions,
    ): SubmissionAcceptance => {
      const { state, refs, flows, editing, workspace, helpers } =
        depsRef.current;
      const { sessionsRef, setSessions } = state;
      const {
        activeSessionIdRef,
        removingSessionIds,
        removingWorktreePaths,
        switchingWorktrees,
        stopSettlingRef,
        turnGen,
        projectLocationSyncs,
      } = refs;
      const {
        applyProjectLocationChange,
        dismissNoticesForContinuedSession,
        enqueueHarnessEvent,
        flushHarnessEvents,
        submitAfterProjectSyncRef,
      } = flows;
      const { editedResends } = editing;
      const { workspaceNavigation, workspacePins } = workspace;
      const { trackSessionEdits, nudgeWorkspace, nudgeOpenEditors } = helpers;
      const remote = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (remote && remoteProjectFor(remote.cwd))
        return !!remoteSessionActions(sessionId)?.submit(
          text,
          attachments,
          options,
        );
      if (editedResends.isActive(sessionId)) return false;
      // Output already received belongs before the submitted user message.
      // Flush before reading the session too, since pending errors can settle it.
      flushHarnessEvents();
      const controlError = orchestrator.submissionError(
        sessionId,
        options?.managed,
      );
      if (controlError) {
        enqueueHarnessEvent(sessionId, { type: "status", text: controlError });
        flushHarnessEvents();
        return false;
      }
      // Look up the managed target once; the checks below and `storedCurrent`
      // both need the same snapshot and nothing between them mutates the list.
      const managedTarget = options?.managed
        ? sessionsRef.current.find((s) => s.id === sessionId)
        : undefined;
      if (options?.managed) {
        if (
          !managedTarget ||
          managedTarget.busy ||
          managedTarget.pendingSwitch ||
          isPreparingHandoff(managedTarget) ||
          removingSessionIds.current.has(sessionId)
        ) {
          options.onSettled?.({
            status: "failed",
            text: "",
            error: trNow("app.gate.session.unavailable"),
          });
          return false;
        }
      }
      if (
        removingSessionIds.current.has(sessionId) ||
        switchingWorktrees.current.has(sessionId) ||
        workspaceNavigation.isSwitching(sessionId)
      )
        return false;
      const storedCurrent = options?.managed
        ? managedTarget
        : sessionsRef.current.find((s) => s.id === sessionId);
      if (options?.appRequestId && storedCurrent?.busy) return false;
      if (
        options?.ciRepair &&
        storedCurrent &&
        (storedCurrent.busy ||
          storedCurrent.pendingSwitch ||
          isPreparingHandoff(storedCurrent))
      )
        return false;
      if (
        !storedCurrent ||
        storedCurrent.worktreeRemoved ||
        [...removingWorktreePaths.current].some((path) =>
          isEqualOrInside(sessionWorkCwd(storedCurrent), path),
        )
      )
        return false;
      const draftBlock = options?.draftBlockId
        ? storedCurrent.blocks.find(
            (block) =>
              block.id === options.draftBlockId &&
              block.role === "user" &&
              block.draft,
          )
        : undefined;
      if (options?.draftBlockId && !draftBlock) return false;
      const draftCleared = draftBlock
        ? {
            ...storedCurrent,
            blocks: storedCurrent.blocks.filter(
              (block) => block.id !== draftBlock.id,
            ),
          }
        : storedCurrent;
      let current = options?.buildTarget
        ? withPlanBuildTarget(draftCleared, options.buildTarget)
        : draftCleared;
      const editedResend = options?.resendEdited
        ? createEditedResendAttempt(current, options.onResendRejected)
        : undefined;
      if (options?.resendEdited && !editedResend) return false;
      const editedProviderTurnId = editedResend?.providerTurnId;
      if (editedResend) {
        current = { ...current, blocks: editedResend.blocks };
      }
      const intent = options?.intent ?? "default";
      if (intent === "orchestrate") {
        try {
          const run = orchestrator.forSession(sessionId);
          if (run && ["active", "paused"].includes(run.status))
            throw new Error(
              trNow("app.gate.proposal.stop_current"),
            );
        } catch (error) {
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: error instanceof Error ? error.message : String(error),
          });
          flushHarnessEvents();
          return false;
        }
      }
      const approvedPlan = options?.planBlockId
        ? current.blocks.find(
            (block) =>
              block.id === options.planBlockId && block.role === "plan",
          )
        : undefined;
      if (intent === "build" && !approvedPlan?.text.trim()) return false;
      if (options?.queuedMessageId) {
        const mode =
          options.followUpBehavior === "steer" ? "steer" : "dispatch";
        if (!queuedMessageForSubmit(current, options.queuedMessageId, mode)) {
          return false;
        }
      }
      const noteCard =
        options && "noteCard" in options ? options.noteCard : current.noteCard;
      const handoffCard =
        options && "handoffCard" in options
          ? options.handoffCard
          : current.handoffCard;
      if (
        !text.trim() &&
        attachments.length === 0 &&
        !noteCard &&
        !handoffCard
      ) {
        return false;
      }
      if (isPreparingHandoff(current)) return false;
      saveRecentModelChoice(current.harness, current.model);
      const initialWorkCwd = sessionWorkCwd(current);
      const createDraftWorktree =
        !current.worktreeCwd && current.workspaceMode === "worktree";
      const submittedText = intent === "build" ? trNow("session.auto_message.build_plan") : text;
      const operatorCommand = consumeOperatorCommand(submittedText);
      if (
        operatorCommand.matched &&
        (intent !== "default" ||
          current.orchestrationLeadId ||
          current.inboxAsk ||
          orchestrator.run(sessionId))
      ) {
        enqueueHarnessEvent(sessionId, {
          type: "status",
          text: trNow("app.operator_conditional"),
        });
        flushHarnessEvents();
        return false;
      }
      // The Mono has app access in every turn, without the command.
      const mono = isMonoSession(sessionId);
      const queuedMonoMessage =
        mono && options?.queuedMessageId
          ? current.queuedMessages?.find(
              (message) => message.id === options.queuedMessageId,
            )
          : undefined;
      const operatorAccess =
        operatorCommand.matched ||
        mono ||
        operatorEnabledInThread(current.blocks);
      const monoFirstTurn =
        mono &&
        !current.blocks.some((block) => block.role === "user" && !block.draft);
      const promptText = operatorCommand.matched
        ? operatorCommand.text.trim() ||
          trNow("operator.cli.explain")
        : submittedText;
      const rawCommand =
        !operatorCommand.matched &&
        isNativeCommandPrompt(submittedText, current.harness);
      const ciContext = options?.ciRepair?.prompt ?? options?.ciContext;
      const harnessText =
        options?.ciRepair?.prompt ??
        (rawCommand ? submittedText : composeNoteMessage(noteCard, promptText));

      const pendingSwitch = pendingComposerSwitch(current);

      // A Mono accepts consecutive messages before its provider is connected.
      // The pending head is delivered once ready; later messages cannot overtake it.
      if (
        mono &&
        !options?.queuedMessageId &&
        (current.busy || current.queuedMessages?.length)
      ) {
        const next = sessionsRef.current.map((session) =>
          session.id === sessionId
            ? enqueueMonoMessage(
                {
                  ...session,
                  inboxCard: rawCommand ? session.inboxCard : undefined,
                  noteCard: rawCommand ? session.noteCard : undefined,
                  handoffCard: rawCommand ? session.handoffCard : undefined,
                },
                {
                  id: crypto.randomUUID(),
                  text,
                  attachments,
                  noteCard,
                  handoffCard,
                  intent,
                },
                rawCommand ? undefined : userTurnCards(noteCard),
              )
            : session,
        );
        sessionsRef.current = next;
        setSessions(next);
        dismissNoticesForContinuedSession(sessionId);
        return true;
      }

      if (mono && current.busy && options?.queuedMessageId) {
        const message = current.queuedMessages?.find(
          (entry) => entry.id === options.queuedMessageId,
        );
        if (
          !message ||
          !canSteerQueuedHead(current) ||
          !canSteerHarness(current.harness) ||
          operatorCommand.matched
        )
          return false;
        const gen = turnGen.current.get(sessionId);
        const change = (update: (session: Session) => Session) => {
          const next = sessionsRef.current.map((session) =>
            session.id === sessionId ? update(session) : session,
          );
          sessionsRef.current = next;
          setSessions(next);
        };
        return deliverQueuedFollowUp({
          message,
          current: () =>
            sessionsRef.current.find((session) => session.id === sessionId),
          isCurrentTurn: () => turnGen.current.get(sessionId) === gen,
          prepare: async () => {
            const latest = sessionsRef.current.find(
              (session) => session.id === sessionId,
            );
            if (latest) await upsertSession(latest);
            return {
              attachments: await prepareAttachments(attachments),
              ...(await preparePrompt(harnessText, {
                harness: current.harness,
                sessionId,
                cwd: initialWorkCwd,
              })),
            };
          },
          steer: (prepared) =>
            steerHarnessTurn({
              harness: current.harness,
              sessionId,
              cwd: initialWorkCwd,
              model: current.model,
              modelSettings: current.modelSettings,
              text: inboxAskPrompt(
                rawCommand ? undefined : current.inboxAsk,
                prepared.text,
              ),
              attachments: prepared.attachments,
              skillIds: prepared.skillIds,
            }),
          delivered: () => {
            change((session) =>
              acknowledgeMonoMessage(session, message, {
                mode: "follow-up",
                text: submittedText,
                attachments: displayAttachments(attachments),
                cards: userTurnCards(noteCard),
              }),
            );
            flushHarnessEvents();
          },
          deferred: () =>
            change((session) => ({ ...session, turnReady: false })),
          failed: (error) =>
            change((session) => ({
              ...session,
              queueStatus: "paused",
              queuedMessages: session.queuedMessages?.map((entry) =>
                entry.id === message.id ? { ...entry, error } : entry,
              ),
            })),
        });
      }

      if (current.busy && !pendingSwitch) {
        if (
          operatorCommand.matched &&
          options?.queuedMessageId &&
          options.followUpBehavior === "steer"
        ) {
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: trNow("app.operator_queued"),
          });
          flushHarnessEvents();
          return false;
        }
        const nativeQueue =
          !mono &&
          intent === "default" &&
          !rawCommand &&
          !operatorCommand.matched &&
          !current.worktreePreparing &&
          !current.queuedMessages?.length &&
          canQueueHarnessTurn({
            harness: current.harness,
            sessionId,
            cwd: initialWorkCwd,
            model: current.model,
            modelSettings: current.modelSettings,
            runtimeMode: current.runtimeMode,
          });
        if (nativeQueue) {
          // The provider owns the queue now. Keep the row visible here until
          // its own user-message event says the turn started, then move the
          // block into the transcript at that exact point; appending it now
          // would place it before the running turn's answer.
          const visible = displayAttachments(attachments);
          const cards = userTurnCards(noteCard);
          const admittedBlock = appendSteerUser(
            { ...current, blocks: [] },
            submittedText,
            visible,
            cards,
          ).blocks[0];
          const queuedId = crypto.randomUUID();
          const nextSessions: Session[] = sessionsRef.current.map(
            (session): Session => {
            if (session.id !== sessionId) return session;
            return {
              ...session,
              inboxCard: undefined,
              noteCard: undefined,
              handoffCard: undefined,
              queuedMessages: [
                ...(session.queuedMessages ?? []),
                {
                  id: queuedId,
                  text: submittedText,
                  attachments,
                  noteCard,
                  handoffCard,
                  intent,
                  admitted: true,
                  admittedBlock,
                },
              ],
              queueStatus:
                session.queueStatus === "paused" ? "paused" : "active",
            };
          });
          sessionsRef.current = nextSessions;
          setSessions(nextSessions);
          dismissNoticesForContinuedSession(sessionId);
          void (async () => {
            try {
              const prepared = await prepareAttachments(attachments);
              const prompt = await preparePrompt(harnessText, {
                harness: current.harness,
                sessionId,
                cwd: initialWorkCwd,
              });
              const admittedId = await queueHarnessTurn({
                harness: current.harness,
                sessionId,
                cwd: initialWorkCwd,
                model: current.model,
                modelSettings: current.modelSettings,
                runtimeMode: current.runtimeMode,
                ephemeral: current.ephemeral === true,
                text: inboxAskPrompt(current.inboxAsk, prompt.text),
                attachments: prepared,
                skillIds: prompt.skillIds,
              });
              const updated: Session[] = sessionsRef.current.map(
                (session): Session =>
                session.id === sessionId
                  ? {
                      ...session,
                      queuedMessages: session.queuedMessages?.map((message) =>
                        message.id === queuedId
                          ? { ...message, admittedId }
                          : message,
                      ),
                    }
                  : session,
              );
              sessionsRef.current = updated;
              setSessions(updated);
            } catch (error: unknown) {
              const message =
                error instanceof Error
                  ? error.message
                  : `${current.harness} could not queue the follow-up`;
              const failed: Session[] = sessionsRef.current.map(
                (session): Session =>
                session.id === sessionId
                  ? {
                      ...session,
                      queueStatus: "paused",
                      queuedMessages: session.queuedMessages?.map((entry) =>
                        entry.id === queuedId
                          ? { ...entry, admitted: false, error: message }
                          : entry,
                      ),
                    }
                  : session,
              );
              sessionsRef.current = failed;
              setSessions(failed);
              enqueueHarnessEvent(sessionId, {
                type: "session.error",
                message,
              });
              flushHarnessEvents();
            }
          })();
          return true;
        }
        const steerable =
          isLiveHarness(current.harness) && canSteerHarness(current.harness);
        const followUpBehavior =
          current.worktreePreparing ||
          intent === "plan" ||
          intent === "orchestrate" ||
          operatorCommand.matched
            ? "queue"
            : // The agent has yielded and only background work is left, which
              // may never end (a dev server). Queuing would park the message
              // behind it, so hand it to the agent now.
              current.backgroundTasks?.length
              ? "steer"
              : // Messaging a Mono mid-reply is like texting a friend twice:
                // it reads the new message now, or right after if it can't.
                mono
                ? steerable
                  ? "steer"
                  : "queue"
                : (options?.followUpBehavior ?? loadFollowUpBehavior());
        if (followUpBehavior === "queue") {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === sessionId
                ? {
                    ...s,
                    inboxCard: rawCommand ? s.inboxCard : undefined,
                    noteCard: rawCommand ? s.noteCard : undefined,
                    handoffCard: rawCommand ? s.handoffCard : undefined,
                    queuedMessages: [
                      ...(s.queuedMessages ?? []),
                      {
                        id: crypto.randomUUID(),
                        text,
                        attachments,
                        noteCard,
                        handoffCard,
                        intent,
                      },
                    ],
                    queueStatus:
                      s.queueStatus === "paused" ? "paused" : "active",
                  }
                : s,
            ),
          );
          dismissNoticesForContinuedSession(sessionId);
          return true;
        }
        if (!steerable) {
          // Harnesses that cannot steer (fx) used to drop the message on the
          // floor here, so a follow-up sent mid-turn just vanished. Say so.
          enqueueHarnessEvent(sessionId, {
            type: "status",
            text: trNow("app.session.followup_midturn", {
              harness: current.harness,
            }),
          });
          flushHarnessEvents();
          return false;
        }
        dismissNoticesForContinuedSession(sessionId);
        const visible = displayAttachments(attachments);
        const cards = userTurnCards(noteCard);
        const nextSessions = sessionsRef.current.map((s) => {
          if (s.id !== sessionId) return s;
          let next: Session = {
            ...s,
            inboxCard: rawCommand ? s.inboxCard : undefined,
            noteCard: rawCommand ? s.noteCard : undefined,
            handoffCard: rawCommand ? s.handoffCard : undefined,
          };
          if (options?.queuedMessageId) {
            next = dequeueQueuedMessage(next, options.queuedMessageId);
          }
          return appendSteerUser(next, submittedText, visible, cards);
        });
        sessionsRef.current = nextSessions;
        setSessions(nextSessions);
        void (async () => {
          try {
            const prepared = await prepareAttachments(attachments);
            const prompt = await preparePrompt(harnessText, {
              harness: current.harness,
              sessionId,
              cwd: initialWorkCwd,
            });
            await steerHarnessTurn({
              harness: current.harness,
              sessionId,
              cwd: initialWorkCwd,
              model: current.model,
              modelSettings: current.modelSettings,
              text: inboxAskPrompt(
                rawCommand ? undefined : current.inboxAsk,
                prompt.text,
              ),
              attachments: prepared,
              skillIds: prompt.skillIds,
            });
          } catch (error: unknown) {
            const message =
              error instanceof Error
                ? error.message
                : `${current.harness} could not steer the active turn`;
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message,
            });
            flushHarnessEvents();
          }
        })();
        return true;
      }

      if (
        !options?.projectLocationReady &&
        looksLikeProject(current.cwd) &&
        !current.worktreeCwd
      ) {
        const key = pathKey(current.cwd);
        let sync = projectLocationSyncs.current.get(key);
        if (!sync) {
          sync = synchronizeProjectLocation(current.cwd);
          projectLocationSyncs.current.set(key, sync);
          void sync.then(
            () => projectLocationSyncs.current.delete(key),
            () => projectLocationSyncs.current.delete(key),
          );
        }
        return submitAfterProjectSync({
          cwd: current.cwd,
          sync,
          applyLocationChange: applyProjectLocationChange,
          submit: async () => {
            const accepted = await submitAfterProjectSyncRef.current(
              sessionId,
              text,
              attachments,
              { ...options, projectLocationReady: true },
            );
            if (!accepted) {
              editedResend?.reject();
              options?.onSettled?.({
                status: "failed",
                text: "",
                error: trNow("app.gate.turn.request_pending"),
              });
            }
            return accepted;
          },
          onError: (error: unknown) => {
            const message =
              error instanceof Error
                ? error.message
                : trNow("app.gate.folder.unavailable");
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message,
            });
            flushHarnessEvents();
            editedResend?.reject();
            options?.onSettled?.({
              status: "failed",
              text: "",
              error: message,
            });
          },
        });
      }

      // A Mono's chat never ends, but the provider session behind it does:
      // once it fills most of the model's context window, this turn starts
      // a fresh one, briefed on where the conversation was.
      const monoRotationReason =
        mono && !pendingSwitch && !editedResend
          ? rotationReason(current)
          : undefined;
      const monoRotation = monoRotationReason
        ? planRotation(
            current.blocks,
            loadMonoRotation(sessionId),
            monoRotationReason,
            Date.now(),
          )
        : undefined;

      const gen = (turnGen.current.get(sessionId) ?? 0) + 1;
      turnGen.current.set(sessionId, gen);
      const proposalId =
        intent === "orchestrate" ? crypto.randomUUID() : undefined;
      let proposalDraft: OrchestrationProposal | undefined = proposalId
        ? {
            version: 1,
            leadId: sessionId,
            cwd: current.cwd,
            checkoutCwd: initialWorkCwd,
            request: harnessText,
            author: {
              harness: current.harness,
              model: current.model,
              name: resolveModel(current.harness, current.model).name,
            },
            settings: { choices: [], maxWorkers: 2 },
            status: "planning",
            title: trNow("app.orchestration_plan"),
            summary: "",
            tasks: [],
          }
        : undefined;
      const isFirstTurn = current.blocks.length === 0;
      const placeholderTitle =
        canReplaceSessionTitle(
          current.title,
          current.harness,
          HARNESS_LABEL[current.harness],
        ) || !!draftBlock;
      const titleSeed =
        isFirstTurn &&
        !current.inboxCard &&
        !current.noteCard &&
        placeholderTitle
          ? titleFromPrompt(
              operatorCommand.matched ? promptText : submittedText,
              current.harness,
              attachments,
            )
          : current.title;
      const visible = displayAttachments(attachments);
      const card =
        options?.secondOpinion ??
        (handoffCard ? handoffTurnCard(handoffCard) : undefined);
      const visibleText = operatorCommand.matched
        ? promptText
        : card?.kind === "handoff"
          ? submittedText
          : card
            ? SECOND_OPINION_TITLE
            : submittedText;
      const cards = {
        ...(rawCommand ? undefined : userTurnCards(noteCard, card)),
        ...(ciContext ? { ciContext } : {}),
        ...(operatorCommand.matched ? { kernelcode: true } : {}),
        ...(intent === "plan" || intent === "orchestrate" ? { intent } : {}),
        ...(options?.appRequestId
          ? { appRequestId: options.appRequestId }
          : {}),
        // The orchestrator writes these turns, not the user; hide them.
        ...(options?.managed || options?.monoSessionCompletion
          ? { internal: true }
          : {}),
        ...(options?.monoSessionCompletion
          ? { monoSessionCompletion: options.monoSessionCompletion }
          : {}),
      };
      const live = isLiveHarness(current.harness);
      const queuedHandoff =
        live && !pendingSwitch ? pendingHandoff(current) : null;

      if (pendingSwitch && current.busy) {
        void cancelHarnessTurn(pendingSwitch.from, sessionId);
      }

      dismissNoticesForContinuedSession(sessionId);
      const commitSubmittedTurn = () => {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== sessionId) return s;
            const draftRemoved = draftBlock
              ? {
                  ...s,
                  blocks: s.blocks.filter(
                    (block) => block.id !== draftBlock.id,
                  ),
                }
              : s;
            const selected = options?.buildTarget
              ? withPlanBuildTarget(draftRemoved, options.buildTarget)
              : draftRemoved;
            const titled = isFirstTurn ? titleSeed : selected.title;
            let next: Session = {
              ...selected,
              usageLimit: undefined,
              worktreePreparing: createDraftWorktree
                ? true
                : selected.worktreePreparing,
              inboxCard:
                rawCommand || options?.ciRepair ? s.inboxCard : undefined,
              noteCard:
                rawCommand || options?.ciRepair ? s.noteCard : undefined,
              handoffCard:
                rawCommand || options?.ciRepair ? s.handoffCard : undefined,
            };
            if (editedResend) {
              next = editedResend.replace(next);
            }
            if (approvedPlan && intent === "build") {
              next = {
                ...next,
                blocks: next.blocks.map((block) =>
                  block.id === approvedPlan.id && block.role === "plan"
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
            if (options?.queuedMessageId) {
              next = dequeueQueuedMessage(next, options.queuedMessageId);
            }
            if (!live) {
              return {
                ...next,
                title: titled,
                pendingSwitch: undefined,
                busy: false,
                blocks: [
                  ...next.blocks,
                  ...(queuedMonoMessage?.blockId
                    ? []
                    : [
                        {
                          id: crypto.randomUUID(),
                          role: "user",
                          text: visibleText,
                          ...(visible.length > 0
                            ? { attachments: visible }
                            : {}),
                          ...cards,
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
            if (pendingSwitch) {
              const sealed = stopStreaming({
                ...next,
                title: titled,
                pendingSwitch: undefined,
              });
              const prepared = appendPreparingHandoff(
                sealed,
                pendingSwitch.from,
                next.harness,
              );
              return queuedMonoMessage
                ? acknowledgeMonoMessage(prepared, queuedMonoMessage, {
                    mode: "new-turn",
                    text: visibleText,
                    attachments: visible,
                    cards,
                  })
                : appendUser(prepared, visibleText, visible, cards);
            }
            return queuedMonoMessage
              ? acknowledgeMonoMessage(
                  { ...next, title: titled },
                  queuedMonoMessage,
                  {
                    mode: "new-turn",
                    text: visibleText,
                    attachments: visible,
                    cards,
                  },
                )
              : appendUser(
                  { ...next, title: titled },
                  visibleText,
                  visible,
                  cards,
                );
          }),
        );
      };
      if (!options?.resendEdited) {
        flushSync(commitSubmittedTurn);
      }

      const launchTitleGeneration = (workCwd: string) => {
        if (
          !live ||
          !shouldGenerateSessionTitle(
            isFirstTurn,
            placeholderTitle,
            options?.refreshTitle,
          )
        ) {
          return;
        }
        const titleMessage =
          harnessText || attachments.map((file) => file.name).join(", ");
        void generateHarnessTitle(current.harness, {
          sessionId,
          cwd: workCwd,
          message: titleMessage,
        })
          .then(async (generated) => {
            if (
              options?.refreshTitle &&
              !isFirstTurn &&
              turnGen.current.get(sessionId) !== gen
            ) {
              return;
            }
            const linkedWorkItem = await resolveLinkedWorkItem(
              titleMessage,
              workCwd,
              generated?.workItem ?? null,
            );
            if (!generated && !linkedWorkItem) return;
            setSessions((prev) =>
              prev.map((s) => {
                if (s.id !== sessionId) return s;
                let next = s;
                if (
                  generated &&
                  (options?.refreshTitle ||
                    canReplaceSessionTitle(s.title, s.harness, titleSeed))
                ) {
                  next = {
                    ...next,
                    title: formatSessionTitle(s.harness, generated.title),
                  };
                }
                if (linkedWorkItem && !next.linkedWorkItem) {
                  next = { ...next, linkedWorkItem };
                }
                return next;
              }),
            );
          })
          .catch(() => undefined);
      };

      if (!live) {
        if (pendingSwitch) {
          void forgetHarnessSession(pendingSwitch.from, sessionId);
        }
        editedResend?.reject();
        options?.onSettled?.({
          status: "failed",
          text: "",
          error: trNow("app.gate.turn.harness_offline"),
        });
        return true;
      }
      if (editedResend && canRewindHarnessLastTurn(current.harness)) {
        editedResends.start(sessionId);
        const locked = sessionsRef.current.map((session) =>
          session.id === sessionId ? { ...session, busy: true } : session,
        );
        sessionsRef.current = locked;
        setSessions(locked);
      }

      if (proposalId && proposalDraft) {
        const draft = proposalDraft;
        setSessions((prev) =>
          prev.map((session) =>
            session.id === sessionId
              ? {
                  ...session,
                  blocks: [...session.blocks, proposalBlock(proposalId, draft)],
                }
              : session,
          ),
        );
      }

      let controlOutcome: ControlOutcome = {
        status: "failed",
        text: "",
        error: trNow("app.gate.turn.failed"),
      };
      let controlText = "";
      let proposalText = "";
      let nativeProposalText = "";
      let completedProposal: OrchestrationProposal | undefined;
      void (async () => {
        let workCwd = initialWorkCwd;
        if (createDraftWorktree) {
          const tree = await createWorktree(
            current.cwd,
            temporaryWorktreeBranchName(),
            current.worktreeBase || "HEAD",
            false,
          );
          workCwd = tree.path;
          workspacePins.current.set(sessionId, currentWorkspace(current.cwd));
          if (proposalDraft)
            proposalDraft = { ...proposalDraft, checkoutCwd: tree.path };
          setSessions((prev) =>
            prev.map((session) =>
              session.id === sessionId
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
          notifyReviewChanged(sessionId);

          const branchMessage =
            harnessText || attachments.map((file) => file.name).join(", ");
          void generateHarnessBranchName(
            pickTextHarness(current.harness),
            workCwd,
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
              setSessions((prev) =>
                prev.map((session) =>
                  session.id === sessionId &&
                  pathKey(sessionWorkCwd(session)) === pathKey(tree.path)
                    ? { ...session, branch: renamed.branch ?? undefined }
                    : session,
                ),
              );
            })
            .catch(() => undefined);
        }
        launchTitleGeneration(workCwd);
        if (turnGen.current.get(sessionId) !== gen) return;
        if (proposalDraft && proposalId) {
          const settings = await discoverOrchestrationSettings();
          if (turnGen.current.get(sessionId) !== gen) return;
          proposalDraft = { ...proposalDraft, settings };
          const discovering = proposalDraft;
          setSessions((prev) =>
            prev.map((session) =>
              session.id === sessionId
                ? withOrchestrationProposal(session, proposalId, discovering)
                : session,
            ),
          );
        }
        let wrap = handoffCard
          ? {
              from: handoffCard.from,
              to: current.harness,
              text: handoffCard.brief,
            }
          : queuedHandoff;
        if (pendingSwitch) {
          let agentText = "";
          if (
            shouldAskOutgoingAgent(current) &&
            isLiveHarness(pendingSwitch.from)
          ) {
            try {
              agentText = await requestOutgoingHandoff({
                harness: pendingSwitch.from,
                sessionId,
                cwd: workCwd,
                model: pendingSwitch.fromModel,
                modelSettings: pendingSwitch.fromSettings,
                userRequest: text,
              });
            } catch {
              agentText = "";
            }
          }
          if (turnGen.current.get(sessionId) !== gen) return;
          const latest = sessionsRef.current.find((s) => s.id === sessionId);
          const brief = chooseHandoffBrief(agentText, latest ?? current, text);
          await forgetHarnessSession(pendingSwitch.from, sessionId);
          if (turnGen.current.get(sessionId) !== gen) return;
          wrap = { from: pendingSwitch.from, to: current.harness, text: brief };
        }

        const revealHandoff = (brief: string) => {
          setSessions((prev) =>
            prev.map((s) => {
              if (s.id !== sessionId || !isPreparingHandoff(s)) return s;
              return { ...completeHandoff(s, brief), busy: true };
            }),
          );
        };

        const planEventKey = planTurnKey(gen);
        let nativePlanSeen = false;
        let providerFailureSeen = false;
        const routePlanEvent = (event: HarnessEvent): HarnessEvent | null => {
          if (event.type === "session.error") providerFailureSeen = true;
          if (proposalDraft) {
            if (event.type === "message.delta") {
              proposalText = (proposalText + event.text).slice(-200_000);
              return null;
            }
            if (event.type === "message.completed") {
              proposalText += "\n";
              return null;
            }
            if (event.type === "plan") {
              nativeProposalText = event.append
                ? nativeProposalText + event.text
                : event.text;
              return null;
            }
          }
          if (intent !== "plan") return event;
          if (event.type === "plan") {
            nativePlanSeen = true;
            return {
              ...event,
              key: planEventKey,
            };
          }
          return event;
        };

        const pendingEditedEvents: HarnessEvent[] = [];
        const applyTurnEvent = (event: HarnessEvent) => {
          orchestrator.observe(sessionId, event);
          if (options?.onSettled && event.type === "message.delta")
            controlText = (controlText + event.text).slice(-20_000);
          if (options?.onSettled && event.type === "message.completed")
            controlText += "\n";
          if (event.type === "session.error")
            controlOutcome.error = event.message;
          if (
            wrap &&
            (event.type === "session.started" ||
              event.type === "session.providerBound")
          ) {
            revealHandoff(wrap.text);
          }
          nudgeOpenEditors(event, workCwd);
          if (!orchestrator.forSession(sessionId))
            trackSessionEdits(sessionId, workCwd, event);
          const routed = routePlanEvent(event);
          if (routed) enqueueHarnessEvent(sessionId, routed);
        };
        const routeTurnEvent = (event: HarnessEvent) => {
          if (turnGen.current.get(sessionId) !== gen) return;
          if (editedResend && !editedResend.isAccepted()) {
            pendingEditedEvents.push(event);
            return;
          }
          applyTurnEvent(event);
        };
        const acceptEditedResend = () => {
          if (!editedResend || editedResend.isAccepted()) return;
          flushSync(commitSubmittedTurn);
          editedResend.markAccepted();
          for (const event of pendingEditedEvents) applyTurnEvent(event);
          pendingEditedEvents.length = 0;
        };
        const recoverEditedResend = () => {
          if (!editedResend || editedResend.isAccepted()) return;
          pendingEditedEvents.length = 0;
          const previous = sessionsRef.current.find(
            (session) => session.id === sessionId,
          );
          const recovered = previous
            ? editedResend.recoverAfterFailure(previous)
            : undefined;
          flushSync(() => {
            setSessions((prev) =>
              prev.map((session) =>
                session.id === sessionId && recovered ? recovered : session,
              ),
            );
          });
        };

        const checkpointTurnId =
          !current.inboxAsk && !orchestrator.forSession(sessionId)
            ? await beginSessionTurn(
                sessionId,
                workCwd,
                sessionEditPaths(current.blocks),
              )
            : undefined;
        if (turnGen.current.get(sessionId) !== gen) {
          if (checkpointTurnId) {
            await finishSessionTurn(sessionId, workCwd, {
              turnId: checkpointTurnId,
            });
          }
          return;
        }
        let buildSucceeded = false;
        try {
          const preparedAttachments = await prepareAttachments(attachments);
          const preparedPrompt =
            intent === "build" && approvedPlan
              ? {
                  text: buildPlanPrompt(approvedPlan.text),
                  skillIds: [] as string[],
                }
              : await preparePrompt(harnessText, {
                  harness: current.harness,
                  sessionId,
                  cwd: workCwd,
                });
          const prompt = preparedPrompt.text;
          const skillIds = preparedPrompt.skillIds;
          const turnPrompt = proposalDraft
            ? options?.orchestrationRetry?.response
              ? orchestrationRepairPrompt({
                  ...proposalDraft,
                  error: options.orchestrationRetry.error,
                  response: options.orchestrationRetry.response,
                })
              : orchestrationPlanningPrompt(
                  prompt,
                  proposalDraft.settings,
                  proposalDraft.checkoutCwd ?? proposalDraft.cwd,
                )
            : intent === "plan" && !rawCommand
              ? planTurnPrompt(prompt)
              : prompt;
          const earlier = queuedHandoff
            ? userMessagesAfterHandoff(current)
            : [];
          if (editedResend && canRewindHarnessLastTurn(current.harness)) {
            try {
              await rewindHarnessLastTurn({
                harness: current.harness,
                sessionId,
                cwd: workCwd,
                model: current.model,
                modelSettings: current.modelSettings,
                runtimeMode: current.runtimeMode,
                ephemeral: current.ephemeral === true,
                controlsAgents:
                  operatorAccess ||
                  orchestrator.run(sessionId)?.status === "active",
                ...(editedProviderTurnId
                  ? { providerTurnId: editedProviderTurnId }
                  : {}),
                onEvent: (event) => {
                  if (turnGen.current.get(sessionId) !== gen) return;
                  enqueueHarnessEvent(sessionId, event);
                },
              });
            } catch (error) {
              flushHarnessEvents();
              editedResend.reject();
              throw error;
            }
            editedResend.markProviderRewound();
            flushHarnessEvents();
            if (turnGen.current.get(sessionId) !== gen) {
              const latest = sessionsRef.current.find(
                (session) => session.id === sessionId,
              );
              if (
                !latest ||
                (!latest.busy &&
                  latest.providerSessionId === current.providerSessionId)
              ) {
                await forgetHarnessSession(current.harness, sessionId);
                if (latest) {
                  setSessions((prev) =>
                    prev.map((session) =>
                      session.id === sessionId &&
                      session.providerSessionId === current.providerSessionId
                        ? { ...session, providerSessionId: undefined }
                        : session,
                    ),
                  );
                }
              }
              recoverEditedResend();
              return;
            }
          }
          const sendTurn = (
            text: string,
            turnAttachments = preparedAttachments,
            turnSkillIds = skillIds,
          ) => {
            const command = rawCommand ? splitNativeCommand(text) : null;
            return sendHarnessTurn({
              harness: current.harness,
              sessionId,
              cwd: workCwd,
              model: current.model,
              modelSettings: current.modelSettings,
              runtimeMode: current.runtimeMode,
              ephemeral: current.ephemeral === true,
              intent: intent === "orchestrate" ? "plan" : intent,
              // A /operator user turn enables app access for this thread;
              // orchestration leads retain their separate control access.
              controlsAgents:
                operatorAccess ||
                orchestrator.run(sessionId)?.status === "active",
              appAccess: operatorAccess,
              text,
              ...(options?.context ? { context: options.context } : {}),
              attachments: turnAttachments,
              skillIds: turnSkillIds,
              ...(command ? { command } : {}),
              ...(editedResend ? { onAccepted: acceptEditedResend } : {}),
              onEvent: routeTurnEvent,
            });
          };
          let sendText = orchestrator.prompt(
            sessionId,
            inboxAskPrompt(
              rawCommand ? undefined : current.inboxAsk,
              wrap && !rawCommand
                ? wrapHandoffPrompt(
                    wrap.text,
                    wrap.from,
                    turnPrompt.trim() || continuePrompt(),
                    earlier,
                  )
                : turnPrompt,
            ),
          );
          // OpenCode's interrupt claims wakes recorded before it, so a prompt
          // admitted mid-stop stays parked. Send only after the abort lands.
          const settling = stopSettlingRef.current.get(sessionId);
          if (settling) await settling.catch(() => undefined);
          if (turnGen.current.get(sessionId) !== gen) return;
          if (monoRotation) {
            await forgetHarnessSession(current.harness, sessionId);
            const fresh = (session: Session) =>
              session.id === sessionId
                ? {
                    ...session,
                    providerSessionId: undefined,
                    context: undefined,
                  }
                : session;
            current = fresh(current);
            sessionsRef.current = sessionsRef.current.map(fresh);
            setSessions((prev) => prev.map(fresh));
            saveMonoRotation(sessionId, monoRotation.rotation);
          }
          // The agent's soul and memory live in its folder. A native session
          // is handed them once, and memory again only when it changes.
          const monoRecord = mono ? monoForSession(sessionId) : undefined;
          const agentLook = monoRecord ? monoLook(monoRecord) : undefined;
          const agentFiles = monoRecord
            ? await loadMonoFiles(monoRecord.id).catch(() => undefined)
            : undefined;
          // Who it is counts as part of its soul: a rename or a change to its
          // projects is handed over too, and so is a change to the fixed rules.
          const handedFiles = agentFiles &&
            agentLook && {
              ...agentFiles,
              soulHash: `${agentFiles.soulHash}:${agentLook.name}:${agentLook.projects
                .map((project) => project.path)
                .join("|")}:${MONO_PROMPT_VERSION}`,
            };
          const agentPlan = handedFiles
            ? planAgentContext(
                sessionId,
                current.providerSessionId,
                handedFiles,
              )
            : undefined;
          const handAgent = agentPlan ? agentPlan.soul : monoFirstTurn;
          // What the app adds to the user's message rather than them.
          const appContext: string[] = [];
          if (monoRotation) {
            appContext.push(monoRotation.brief(sessionId));
          }
          // Habit posts land in the chat outside any turn, so the Mono's
          // session has not seen them; the next message carries them once.
          const habitPosts = mono ? unseenHabitPosts(current.blocks) : [];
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
          // The toggle may have been armed before this session had a project;
          // the grant is attempted here too, where cwd is known and fresh.
          if (notesPrompt && looksLikeProject(current.cwd)) {
            void enableNotesAccess(sessionId, current.cwd).catch(
              () => undefined,
            );
          }
          if (operatorCommand.matched || handAgent) {
            const cli = `${shellPath(await invoke<string>("app_cli_path"))} app`;
            appContext.push(
              `<kernelcode_app>\n${handAgent ? "App access is always enabled in this thread." : "The user's Operator command enables app access in this thread, including later turns without the command."} You can start sessions, list and create project worktrees, choose a new session's checkout, read, continue, stop, archive or delete other project sessions, save unsent drafts, organize session folders, and read or write saved notes through its local CLI. Run \`${cli} --help\` when you need the exact commands and JSON fields. When reading another session, start with its latest two or three user/assistant exchanges. Request older exchanges with nextBefore or a larger excerpt only if needed. The CLI uses a session credential already in your environment; never print it. New sessions inherit this session's permission mode unless runtimeMode is set explicitly. For a new session with a draft, call sessions.start with its prompt and draft:true; do not submit a seed prompt. Sessions you start appear in the user's sidebar under this session without opening; the user opens them when they want. Only set placement right or down, or reveal:true, when the user asks to see a session open or side by side. The returned ID can be used as besideSessionId to split its pane again or moved into a folder immediately. A normal sessions.start submits its prompt but returns after acceptance, so do not wait for that agent to finish before organizing it.\n</kernelcode_app>`,
            );
          }
          // A Mono reads who it is ahead of the message, so it never takes it
          // for something the user pasted. A command must stay first.
          if (mono && !rawCommand) sendText = monoTurn(sendText, appContext);
          else if (appContext.length)
            sendText += `\n\n${appContext.join("\n\n")}`;
          await sendTurn(sendText);
          if (agentFiles) {
            recordAgentContext(
              sessionId,
              sessionsRef.current.find((session) => session.id === sessionId)
                ?.providerSessionId ?? current.providerSessionId,
              handedFiles ?? agentFiles,
            );
          }
          acceptEditedResend();
          if (proposalDraft && !providerFailureSeen) {
            completedProposal = await completeOrRepairOrchestrationProposal(
              proposalDraft,
              nativeProposalText || proposalText,
              async (repairPrompt) => {
                proposalText = "";
                nativeProposalText = "";
                await sendTurn(repairPrompt, []);
                if (providerFailureSeen)
                  throw new Error(
                    controlOutcome.error ?? trNow("app.gate.proposal.repair_failed"),
                  );
                return nativeProposalText || proposalText;
              },
              () =>
                turnGen.current.get(sessionId) === gen &&
                !isProviderFailureText(nativeProposalText || proposalText),
            );
          }
          if (turnGen.current.get(sessionId) !== gen) return;
          if (wrap) {
            // Settle the ref too: the flush in `finally` rebuilds sessions from
            // it, and a stale ref would drop the consumed flag and resend the
            // recap with every later turn.
            sessionsRef.current = sessionsRef.current.map((s) => {
              if (s.id !== sessionId) return s;
              const ready = isPreparingHandoff(s)
                ? completeHandoff(s, wrap.text)
                : s;
              // A command owns its arguments; deliver the recap with the next chat prompt.
              return rawCommand ? ready : consumeHandoff(ready);
            });
            setSessions(sessionsRef.current);
          }
          buildSucceeded = true;
        } catch (error: unknown) {
          recoverEditedResend();
          if (turnGen.current.get(sessionId) !== gen) return;
          if (wrap) revealHandoff(wrap.text);
          const message =
            error instanceof Error
              ? error.message
              : String(error) || `${current.harness} adapter failed`;
          controlOutcome.error = message;
          if (!providerFailureSeen) {
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message,
            });
          }
          providerFailureSeen = true;
        } finally {
          // A failed provider can leave its process writing after the event
          // stream ends. Stop it before recording the final workspace state.
          if (providerFailureSeen && turnGen.current.get(sessionId) === gen) {
            await stopHarnessSession(current.harness, sessionId).catch(
              () => undefined,
            );
          }
          if (checkpointTurnId) {
            await finishSessionTurn(sessionId, workCwd, {
              turnId: checkpointTurnId,
            });
          }
          if (turnGen.current.get(sessionId) === gen) {
            flushHarnessEvents();
            controlOutcome = {
              status:
                providerFailureSeen ||
                isProviderFailureText(controlText) ||
                !buildSucceeded
                  ? "failed"
                  : "completed",
              text: controlText.trim(),
              ...(providerFailureSeen ? { error: controlOutcome.error } : {}),
            };
            await flushSessionCheckpoint(sessionId);
            setSessions((prev) =>
              prev.map((s) => {
                if (s.id !== sessionId) return s;
                const stopped = stopStreaming(s);
                const providerFailed =
                  providerFailureSeen ||
                  isProviderFailureText(lastAssistantTextInTurn(stopped));
                const finalized =
                  proposalDraft && proposalId
                    ? withOrchestrationProposal(
                        stopped,
                        proposalId,
                        completedProposal && !providerFailed && buildSucceeded
                          ? completedProposal
                          : completeOrchestrationProposal(
                              proposalDraft,
                              nativeProposalText || proposalText,
                              providerFailed || !buildSucceeded
                                ? (controlOutcome.error ??
                                    trNow("app.gate.proposal.planning_failed"))
                                : undefined,
                            ),
                      )
                    : intent === "plan" && !nativePlanSeen && !providerFailed
                      ? promoteLastAssistantToPlan(stopped, planEventKey)
                      : stopped;
                const withStatus =
                  approvedPlan && intent === "build"
                    ? withPlanStatus(
                        finalized,
                        approvedPlan.id,
                        buildSucceeded && !providerFailed ? "built" : "ready",
                      )
                    : finalized;
                // A completed turn with no assistant prose would otherwise
                // leave only the timer and empty space; say what happened.
                // Plans and native commands are answers without prose.
                if (
                  intent === "plan" ||
                  intent === "orchestrate" ||
                  rawCommand ||
                  !turnNeedsNoResponseNotice(withStatus, providerFailed)
                ) {
                  return withStatus;
                }
                return applyHarnessEvent(withStatus, {
                  type: "status",
                  text: trNow("app.session.no_response"),
                });
              }),
            );
            // A worktree removed outside the app fails every turn. Detach the
            // session as an in-app removal would, so it can pick a new checkout.
            const worktreePath = current.worktreeCwd;
            if (providerFailureSeen && worktreePath) {
              void worktreeDeletedExternally(worktreePath)
                .then((deleted) => {
                  if (!deleted || switchingWorktrees.current.has(sessionId))
                    return;
                  // Through the ref too, or a pending event flush puts it back.
                  sessionsRef.current = sessionsRef.current.map((s) =>
                    s.id === sessionId &&
                    !s.busy &&
                    !s.worktreeRemoved &&
                    s.worktreeCwd === worktreePath
                      ? detachSessionWorktree(s, s.cwd, worktreePath)
                      : s,
                  );
                  setSessions(sessionsRef.current);
                })
                .catch(() => undefined);
            }
            // Next tick: the flush above has rendered by then, so the banner
            // quotes the reply's final text rather than the previous batch.
            window.setTimeout(() => {
              const finished = sessionsRef.current.find(
                (s) => s.id === sessionId,
              );
              const visible = sessionId === activeSessionIdRef.current;
              // A habit's hidden run speaks through its Mono's chat instead.
              if (finished && !isHabitRun(sessionId))
                void announceSessionFinished(finished, visible);
            }, 0);
            notifyReviewChanged(sessionId);
            notifyGitChanged();
            nudgeWorkspace(workCwd);
            nudgeWatchedFiles();
            window.setTimeout(() => nudgeWatchedFiles(), 150);
          }
        }
      })()
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          controlOutcome = {
            status: "failed",
            text: controlText,
            error: message,
          };
          if (turnGen.current.get(sessionId) === gen) {
            enqueueHarnessEvent(sessionId, {
              type: "session.error",
              message,
            });
            flushHarnessEvents();
            setSessions((prev) =>
              prev.map((session) => {
                if (session.id !== sessionId) return session;
                const stopped = {
                  ...stopStreaming(session),
                  worktreePreparing: undefined,
                };
                return proposalId && proposalDraft
                  ? withOrchestrationProposal(
                      stopped,
                      proposalId,
                      completeOrchestrationProposal(
                        proposalDraft,
                        "",
                        controlOutcome.error,
                      ),
                    )
                  : stopped;
              }),
            );
          }
        })
        .finally(() => {
          editedResend?.reject();
          if (editedResend) editedResends.finish(sessionId);
          options?.onSettled?.(
            turnGen.current.get(sessionId) !== gen
              ? { status: "cancelled", text: controlText }
              : controlOutcome,
          );
        });
      return true;
    },
    [],
  );

  return { submitSession };
}
