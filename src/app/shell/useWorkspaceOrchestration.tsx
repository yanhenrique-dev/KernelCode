import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

import { useApprovalHandlers } from "../hooks/useApprovalHandlers";
import { useCliLaunch } from "../hooks/useCliLaunch";
import { submitWithSettlement } from "../model/managedSubmission";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import { invokeCommand } from "../../platform/tauri/commands";
import { invoke } from "../../platform/tauri/invoke";
import { orchestrationCheckoutCwd } from "../../features/orchestration/model/orchestration";
import { orchestrationProjectCwd } from "../../features/orchestration/model/orchestration";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { workspaceIdentity } from "../../features/orchestration/model/orchestration";
import { modelsFor } from "../../features/sessions/model/models";
import { isHarnessAvailable } from "../../integrations/harness/core/availability";
import { attachOrchestrationWorkers } from "../../features/orchestration/model/orchestrationWorkspace";
import { consolidateOrchestrationTabs } from "../../features/orchestration/model/orchestrationWorkspace";
import { flushSync } from "react-dom";
import { useEffect } from "react";
import { useLayoutEffect } from "react";
import { createOrchestrationWorktree } from "../overlays/worktreeModel";
import { detachSessionWorktree } from "../overlays/worktreeModel";
import { createWorktree } from "../overlays/worktreeModel";
import { listWorktrees } from "../overlays/worktreeModel";
import { orchestrationWorktreeBranchName } from "../overlays/worktreeModel";
import { removeOrchestrationBranch } from "../overlays/worktreeModel";
import { removeOrchestrationWorktree } from "../overlays/worktreeModel";
import { appendSteerUser } from "../../integrations/harness";
import { bindHarnessSession } from "../../integrations/harness";
import { canSteerHarness } from "../../integrations/harness";
import { forgetHarnessSession } from "../../integrations/harness";
import { isLiveHarness } from "../../integrations/harness";
import { respondHarnessApproval } from "../../integrations/harness";
import { respondHarnessQuestion } from "../../integrations/harness";
import { steerHarnessTurn } from "../../integrations/harness";
import { stopHarnessSession } from "../../integrations/harness";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import {
  applySessionCheckpoint,
  forgetSessionCheckpoint,
  flushSessionCheckpoint,
  notifyReviewChanged,
  sessionCheckpointCleanupSafe,
} from "./workspaceModelBridge";
import { mergeModelSettings } from "../../features/sessions/model/models";
import { resolveModel } from "../../features/sessions/model/models";
import { pathKey } from "../../shared/lib/paths";
import { sameProjectPath } from "../../features/projects/model/recents";
import { HARNESSES } from "../../features/sessions/model/session";
import { newSession } from "../../features/sessions/model/session";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import { getSession } from "../../features/sessions/data/sessionStore";
import { shouldPersistSession } from "../../features/sessions/data/sessionStore";
import { upsertSession } from "../../features/sessions/data/sessionStore";
import { flushSessionWrites } from "../../features/sessions/data/sessionStore";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { logError } from "../../shared/lib/log";

export function useWorkspaceOrchestration(state: WorkspaceBtwCommandsState) {
  const {
    activeTabId,
    checkOpenWorktreeFiles,
    decideMonoBlockRef,
    ensureOpenSession,
    flushHarnessEvents,
    focusOpenSession,
    launchSession,
    monoCompletionBatches,
    onRemoveHistorySession,
    onSaveDraft,
    onSelectHistorySession,
    onStop,
    orchestrationRuns,
    removingSessionIds,
    sessions,
    sessionsRef,
    setActiveTabId,
    setHistory,
    setInspectedWorkerId,
    setSessions,
    setStoredLinkedSessions,
    setTabs,
    submitSession,
    switchingWorktrees,
    t,
    tabs,
    turnGen,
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

  useEffect(() => {
    setSessions((prev) => attachOrchestrationWorkers(prev, orchestrationRuns));
  }, [orchestrationRuns]);

  useEffect(() => {
    const next = consolidateOrchestrationTabs(
      tabs,
      activeTabId,
      orchestrationRuns,
    );
    if (next.tabs !== tabs) setTabs(next.tabs);
    if (next.activeTabId !== activeTabId) setActiveTabId(next.activeTabId);
  }, [tabs, activeTabId, orchestrationRuns]);

  useLayoutEffect(() => {
    orchestrator.bind({
      session: (id) => sessionsRef.current.find((session) => session.id === id),
      sessions: () => sessionsRef.current,
      choices: () =>
        HARNESSES.filter(isHarnessAvailable).map((harness) => ({
          harness,
          models: modelsFor(harness).map(({ id, name }) => ({ id, name })),
        })),
      createWorker: async (run, task) => {
        const projectCwd = orchestrationProjectCwd(run);
        const leadCheckoutCwd = orchestrationCheckoutCwd(run);
        const lead = sessionsRef.current.find(
          (session) => session.id === run.leadId,
        );
        if (!lead) throw new Error(t("app.gate.lead.unavailable"));
        const workspace =
          task.workspacePolicy === "shared"
            ? workspaceIdentity(projectCwd, leadCheckoutCwd)
            : task.workspace
              ? await listWorktrees(leadCheckoutCwd).then((listed) => {
                  const tree = listed.worktrees.find(
                    (entry) =>
                      pathKey(entry.path) ===
                      pathKey(task.workspace!.checkoutCwd),
                  );
                  if (!tree)
                    throw new Error(t("app.gate.worker.worktree_missing"));
                  return workspaceIdentity(
                    projectCwd,
                    tree.path,
                    tree.branch ?? task.workspace!.branch,
                  );
                })
              : await createOrchestrationWorktree(
                  leadCheckoutCwd,
                  orchestrationWorktreeBranchName(task.id),
                ).then((tree) =>
                  workspaceIdentity(
                    projectCwd,
                    tree.path,
                    tree.branch ?? undefined,
                  ),
                );
        const checkoutCwd = workspace.checkoutCwd;
        const scratchDir = await invoke<string>("control_attach_worker", {
          leadId: run.leadId,
          sessionId: task.sessionId,
        });
        const existing = sessionsRef.current.find(
          (session) => session.id === task.sessionId,
        );
        if (existing) {
          if (
            existing.harness !== task.harness ||
            existing.model !== task.model ||
            !sameProjectPath(existing.cwd, projectCwd) ||
            (!existing.worktreeRemoved &&
              !sameProjectPath(sessionWorkCwd(existing), checkoutCwd))
          )
            throw new Error(t("app.gate.worker.config_changed"));
          // The lead's runtime mode governs its agents, including across a
          // change mid-run.
          const synced = {
            ...existing,
            cwd: projectCwd,
            worktreeCwd: sameProjectPath(projectCwd, checkoutCwd)
              ? undefined
              : checkoutCwd,
            branch: workspace.branch,
            worktreeRemoved: false,
            runtimeMode: lead.runtimeMode,
            orchestrationLeadId: run.leadId,
          };
          await upsertSession(synced);
          const next = sessionsRef.current.map((session) =>
            session.id === synced.id ? synced : session,
          );
          sessionsRef.current = next;
          setSessions(next);
          return { scratchDir, workspace };
        }
        const restored = await getSession(task.sessionId);
        if (
          restored &&
          (restored.harness !== task.harness || restored.model !== task.model)
        )
          throw new Error(t("app.gate.worker.model_mismatch"));
        const fresh = {
          ...newSession(task.harness, projectCwd, task.model, lead.runtimeMode),
          ...(sameProjectPath(projectCwd, checkoutCwd)
            ? {}
            : { worktreeCwd: checkoutCwd, branch: workspace.branch }),
          ...(task.modelSettings
            ? {
                modelSettings: mergeModelSettings(
                  resolveModel(task.harness, task.model),
                  task.modelSettings,
                ),
              }
            : {}),
        };
        const base = restored
          ? {
              ...restored,
              busy: false,
              cwd: projectCwd,
              worktreeCwd: sameProjectPath(projectCwd, checkoutCwd)
                ? undefined
                : checkoutCwd,
              branch: sameProjectPath(projectCwd, checkoutCwd)
                ? undefined
                : workspace.branch,
              worktreeRemoved: false,
              runtimeMode: lead.runtimeMode,
            }
          : {
              ...fresh,
              id: task.sessionId,
              title: task.title,
            };
        const worker = { ...base, orchestrationLeadId: run.leadId };
        if (worker.providerSessionId)
          bindHarnessSession(
            worker.harness,
            worker.id,
            worker.providerSessionId,
            sessionWorkCwd(worker),
            worker.providerAccountId,
            worker.blocks,
          );
        await upsertSession(worker);
        const next = [...sessionsRef.current, worker];
        sessionsRef.current = next;
        setSessions(next);
        // Workers belong to the lead's agent panel; no workspace tab is created.
        return { scratchDir, workspace };
      },
      integrateWorker: async (run, task) => {
        const fromCwd = task.workspace?.checkoutCwd;
        if (!fromCwd)
          throw new Error(t("app.gate.worker.checkout_unavailable"));
        const session = sessionsRef.current.find(
          (entry) => entry.id === task.sessionId,
        );
        if (session)
          await Promise.all(
            sessionChildHarnesses(session).map((harness) =>
              stopHarnessSession(harness, task.sessionId),
            ),
          );
        await invokeCommand("harness_kill", { sessionId: task.sessionId });
        await invokeCommand("control_turn_finished", {
          sessionId: task.sessionId,
        });
        await flushSessionCheckpoint(task.sessionId);
        const listed = await listWorktrees(orchestrationCheckoutCwd(run));
        const workerTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, fromCwd),
        );
        const leadTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, orchestrationCheckoutCwd(run)),
        );
        if (!workerTree || !leadTree)
          throw new Error(t("app.gate.worker.checkout_gone"));
        if (workerTree.head !== leadTree.head)
          throw new Error(t("app.gate.worker.branch_moved_running"));
        return applySessionCheckpoint(
          task.sessionId,
          fromCwd,
          orchestrationCheckoutCwd(run),
        );
      },
      cleanupWorker: async (run, task, onlyIfUnchanged) => {
        const workspace = task.workspace;
        if (!workspace || workspace.kind !== "worktree") return true;
        const path = workspace.checkoutCwd;
        await flushSessionCheckpoint(task.sessionId);
        const listed = await listWorktrees(orchestrationCheckoutCwd(run));
        const exists = listed.worktrees.some(
          (tree) => pathKey(tree.path) === pathKey(path),
        );
        if (!exists && onlyIfUnchanged) return false;
        const workerTree = listed.worktrees.find(
          (tree) => pathKey(tree.path) === pathKey(path),
        );
        const leadTree = listed.worktrees.find((tree) =>
          sameProjectPath(tree.path, orchestrationCheckoutCwd(run)),
        );
        if (
          exists &&
          (!workerTree || !leadTree || workerTree.head !== leadTree.head)
        ) {
          if (onlyIfUnchanged) return false;
          throw new Error(t("app.gate.worker.branch_moved"));
        }
        if (onlyIfUnchanged) {
          const safe = await sessionCheckpointCleanupSafe(task.sessionId, path);
          if (!safe) return false;
        } else if (exists) {
          // Re-verify immediately before destructive cleanup. The operation is
          // idempotent, so this also finishes a partially applied integration.
          await applySessionCheckpoint(
            task.sessionId,
            path,
            orchestrationCheckoutCwd(run),
          );
        }

        if (exists) {
          onStop(task.sessionId, true);
          const session = sessionsRef.current.find(
            (entry) => entry.id === task.sessionId,
          );
          if (session) {
            await Promise.all(
              sessionChildHarnesses(session).map((harness) =>
                stopHarnessSession(harness, task.sessionId),
              ),
            );
          }
          await invokeCommand("harness_kill", { sessionId: task.sessionId });
          await invokeCommand("control_turn_finished", {
            sessionId: task.sessionId,
          });
          await flushSessionWrites();
          checkOpenWorktreeFiles(path);
          const removed = await removeOrchestrationWorktree(
            orchestrationCheckoutCwd(run),
            path,
          );
          const affected = new Set([task.sessionId, ...removed.sessionIds]);
          sessionsRef.current = sessionsRef.current.map((session) =>
            affected.has(session.id)
              ? detachSessionWorktree(session, removed.projectCwd, path)
              : session,
          );
          setSessions(sessionsRef.current);
          const detachSummary = (entry: SessionSummary) =>
            affected.has(entry.id)
              ? detachSessionWorktree(entry, removed.projectCwd, path)
              : entry;
          setHistory((current) => current.map(detachSummary));
          setStoredLinkedSessions((current) => current.map(detachSummary));
          if (session)
            await Promise.allSettled(
              sessionChildHarnesses(session).map((harness) =>
                forgetHarnessSession(harness, task.sessionId),
              ),
            );
        } else {
          const detached = sessionsRef.current.find(
            (entry) => entry.id === task.sessionId,
          );
          if (detached && !detached.worktreeRemoved) {
            const next = detachSessionWorktree(
              detached,
              orchestrationProjectCwd(run),
              path,
            );
            sessionsRef.current = sessionsRef.current.map((entry) =>
              entry.id === task.sessionId ? next : entry,
            );
            setSessions(sessionsRef.current);
            if (shouldPersistSession(next)) await upsertSession(next);
          }
        }
        if (workspace.branch)
          await removeOrchestrationBranch(
            orchestrationCheckoutCwd(run),
            workspace.branch,
          );
        await forgetSessionCheckpoint(task.sessionId);
        notifyReviewChanged(task.sessionId);
        return true;
      },
      submit: (id, text, done) => {
        void submitWithSettlement({
          submit: (onSettled) => {
            let acceptance: SubmissionAcceptance = false;
            // Commit an immediate turn before another scheduler update. A
            // deferred submission flushes its own turn after synchronization.
            flushSync(() => {
              acceptance = submitSession(id, text, [], {
                managed: true,
                onSettled,
              });
            });
            return acceptance;
          },
          onSettled: done,
          rejectionMessage: t("app.gate.agent.cannot_accept"),
        }).catch(logError);
      },
      steer: async (id, text) => {
        flushHarnessEvents();
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (!session) throw new Error(t("app.gate.agent.unavailable"));
        if (!session.busy) throw new Error(t("app.gate.agent.no_turn"));
        if (
          !isLiveHarness(session.harness) ||
          !canSteerHarness(session.harness)
        )
          throw new Error(
            `${session.harness} cannot take guidance mid-turn. Wait for the turn to finish, then use message.`,
          );
        // Record it on the worker before dispatch, so its own transcript shows
        // why it changed course even if the harness call then fails.
        const next = sessionsRef.current.map((entry) =>
          entry.id === id ? appendSteerUser(entry, text) : entry,
        );
        sessionsRef.current = next;
        setSessions(next);
        await steerHarnessTurn({
          harness: session.harness,
          sessionId: id,
          cwd: sessionWorkCwd(session),
          model: session.model,
          modelSettings: session.modelSettings,
          text,
        });
      },
      respondApproval: (id, requestId, decision) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (session)
          respondHarnessApproval(session.harness, id, requestId, decision);
      },
      answerQuestion: (id, requestId, reply) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        if (session)
          respondHarnessQuestion(session.harness, id, requestId, reply);
      },
      stop: async (id) => {
        const session = sessionsRef.current.find((entry) => entry.id === id);
        onStop(id, true);
        try {
          if (session)
            await Promise.all(
              sessionChildHarnesses(session).map((harness) =>
                stopHarnessSession(harness, id),
              ),
            );
        } finally {
          // Also reap processes left behind by a renderer reload, before the
          // corresponding session has been restored in this window.
          await invoke("harness_kill", { sessionId: id });
          await invoke("control_turn_finished", { sessionId: id });
        }
      },
    });
  }, [checkOpenWorktreeFiles, submitSession, onStop, flushHarnessEvents]);

  useEffect(() => {
    orchestrator.sync();
  }, [sessions]);

  useCliLaunch({
    sessions: {
      ref: sessionsRef,
      set: setSessions,
      ensureOpen: ensureOpenSession,
      submit: submitSession,
      saveDraft: onSaveDraft,
      turnGen,
    },
    launch: { start: launchSession },
    lifecycle: {
      stop: onStop,
      remove: onRemoveHistorySession,
      removing: removingSessionIds,
      switchingWorktrees,
      flushEvents: flushHarnessEvents,
    },
    mono: { completionBatches: monoCompletionBatches },
    worktrees: { list: listWorktrees, create: createWorktree },
    reply: {
      respond: (id, response) => invoke("control_reply", { id, response }),
      onError: logError,
    },
  });

  return {
    ...state,
    onApproval,
    onQuestionReply,
    onQuestionInteraction,
    onOpenApprovalSession,
  };
}


export type WorkspaceOrchestrationState = ReturnType<typeof useWorkspaceOrchestration>;
