import { useCallback, useRef } from "react";
import { invoke } from "../../platform/tauri/invoke";
import { trNow } from "../model/localeNow";
import type { SubmitOptions } from "../model/submission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import type { Attachment, Session } from "../../features/sessions/model/session";
import type { HarnessEvent } from "../../integrations/harness";
import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import type { OrchestrationProposal } from "../../features/orchestration/model/orchestrationPlan";
import { applyHarnessEvent, canRewindHarnessLastTurn, cancelHarnessTurn, forgetHarnessSession, generateHarnessBranchName, isLiveHarness, pickTextHarness, promoteLastAssistantToPlan, rewindHarnessLastTurn, sendHarnessTurn, stopHarnessSession, stopStreaming } from "../../integrations/harness";
import { buildPlanPrompt, isProviderFailureText, planTurnKey, planTurnPrompt } from "../../features/sessions/model/plan";
import { prepareAttachments } from "../../features/sessions/model/attachments";
import { beginSessionTurn, finishSessionTurn, flushSessionCheckpoint, notifyReviewChanged } from "../../features/sessions/model/checkpoint";
import { sessionEditPaths } from "../../features/sessions/model/checkpointEdits";
import { chooseHandoffBrief, completeHandoff, consumeHandoff, isPreparingHandoff, shouldAskOutgoingAgent, userMessagesAfterHandoff, wrapHandoffPrompt } from "../../features/sessions/model/handoff";
import { requestOutgoingHandoff } from "../../features/sessions/model/handoffTurn";
import { inboxAskPrompt } from "../../features/inbox/model/inboxAsk";
import { continuePrompt } from "../../features/sessions/model/inFlight";
import { preparePrompt } from "../../features/sessions/model/promptPreparation";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import { loadAgentNotesEnabled } from "../../features/settings/model/prefs";
import { splitNativeCommand } from "../../integrations/harness/core/nativeCommands";
import { createWorktree, detachSessionWorktree, namedWorktreeBranch, renameWorktreeBranch, temporaryWorktreeBranchName, worktreeDeletedExternally } from "../../features/source-control/model/worktrees";
import { announceSessionFinished } from "../../features/notifications/data/notifications";
import { orchestrator, shellPath } from "../../features/orchestration/model/orchestration";
import { discoverOrchestrationSettings } from "../../features/orchestration/model/orchestrationCatalog";
import { completeOrRepairOrchestrationProposal, completeOrchestrationProposal, orchestrationPlanningPrompt, orchestrationRepairPrompt, withOrchestrationProposal } from "../../features/orchestration/model/orchestrationPlan";
import { looksLikeProject } from "../../features/projects/model/recents";
import { enableNotesAccess } from "../../features/notes/data/notesAccess";
import { nudgeWatchedFiles } from "../../features/files/model/fileWatch";
import { habitPostsContext, isHabitRun, unseenHabitPosts } from "../../features/monos/model/monoHabits";
import { monoForSession, monoLook } from "../../features/monos/model/mono";
import { MONO_PROMPT_VERSION, loadMonoFiles, monoContext, monoTurn, planAgentContext, recordAgentContext } from "../../features/monos/model/monoFiles";
import { saveMonoRotation } from "../../features/monos/model/monoRotation";
import { notifyGitChanged } from "../../platform/tauri/fs";
import { pathKey } from "../../shared/lib/paths";
import { currentWorkspace, lastAssistantTextInTurn, turnNeedsNoResponseNotice, withPlanStatus } from "../model/submissionFacts";
import { prepareSubmission } from "./submission/admission";
import { settleOfflineTurn } from "./submission/gate";
import { buildProposalDraft, insertProposalDraft } from "./submission/plan";
import { buildOptimisticTurn, commitOptimistic, lockEditedResend, restoreOptimisticSession } from "./submission/optimistic";
import { launchTitleGeneration } from "./submission/title";
import type { SessionSubmitDeps } from "./submission/types";

export type { SessionSubmitDeps };

/**
 * One short line of system context for opt-in, read-only Notes access. No note
 * body or title ever enters the prompt; the agent fetches what it needs.
 */
export function agentNotesPrompt(): string | null {
  if (!loadAgentNotesEnabled()) return null;
  return "<kernelcode_notes>Notes access is on. Use the KernelCode CLI `notes list` and `notes read <id>` to read notes from this project and notes with no project; notes from other projects are not available. Read-only: no note bodies are included here.</kernelcode_notes>";
}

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

      const decision = prepareSubmission({
        sessionId,
        text,
        attachments,
        options,
        ports: {
          sessionsRef,
          setSessions,
          removingSessionIds: removingSessionIds.current,
          removingWorktreePaths: removingWorktreePaths.current,
          switchingWorktrees: switchingWorktrees.current,
          isSwitchingNavigation: (id) => workspaceNavigation.isSwitching(id),
          editedResends,
          enqueueHarnessEvent,
          flushHarnessEvents,
          turnGen,
          dismissNoticesForContinuedSession,
          projectLocationSyncs,
          applyProjectLocationChange,
          submitAfterProjectSync: () => submitAfterProjectSyncRef.current,
        },
      });
      if (decision.kind === "acceptance") return decision.acceptance;
      const { candidate, plan, monoRotation } = decision;
      const {
        editedResend,
        editedProviderTurnId,
        intent,
        approvedPlan,
        handoffCard,
      } = candidate;
      let current = candidate.current;
      const {
        mono,
        monoFirstTurn,
        harnessText,
        rawCommand,
        operatorAccess,
        operatorCommand,
        pendingSwitch,
        initialWorkCwd,
        createDraftWorktree,
        live,
        queuedHandoff,
      } = plan;

      const gen = (turnGen.current.get(sessionId) ?? 0) + 1;
      turnGen.current.set(sessionId, gen);
      const proposalId =
        intent === "orchestrate" ? crypto.randomUUID() : undefined;
      let proposalDraft: OrchestrationProposal | undefined = proposalId
        ? buildProposalDraft({
            proposalId,
            sessionId,
            session: current,
            checkoutCwd: initialWorkCwd,
            request: harnessText,
          })
        : undefined;

      if (pendingSwitch && current.busy) {
        void cancelHarnessTurn(pendingSwitch.from, sessionId);
      }

      dismissNoticesForContinuedSession(sessionId);
      const optimisticTurn = buildOptimisticTurn({
        sessionId,
        candidate,
        plan,
        options,
      });
      const commitSubmittedTurn = () =>
        commitOptimistic({ turn: optimisticTurn, setSessions });
      if (!options?.resendEdited) {
        commitSubmittedTurn();
      }

      const generateTitle = (workCwd: string) =>
        launchTitleGeneration({
          sessionId,
          harness: current.harness,
          live,
          isFirstTurn: plan.isFirstTurn,
          placeholderTitle: plan.placeholderTitle,
          titleSeed: plan.titleSeed,
          refreshTitle: options?.refreshTitle,
          harnessText,
          attachments,
          gen,
          turnGen,
          setSessions,
          workCwd,
        });

      if (!live) {
        settleOfflineTurn({
          sessionId,
          pendingSwitch,
          editedResend,
          onSettled: options?.onSettled,
        });
        return true;
      }
      if (editedResend && canRewindHarnessLastTurn(current.harness)) {
        editedResends.start(sessionId);
        lockEditedResend({ sessionId, sessionsRef, setSessions });
      }

      if (proposalId && proposalDraft) {
        insertProposalDraft({
          sessionId,
          proposalId,
          draft: proposalDraft,
          setSessions,
        });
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
        generateTitle(workCwd);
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
          commitSubmittedTurn();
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
          restoreOptimisticSession({ sessionId, recovered, setSessions });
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
                    controlOutcome.error ??
                      trNow("app.gate.proposal.repair_failed"),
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
