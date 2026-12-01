import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

import { invokeCommand } from "../../platform/tauri/commands";
import {
  orchestrationCheckoutCwd,
  orchestrationProjectCwd,
} from "../../features/orchestration/model/orchestration";
import type { OrchestrationHost } from "../../features/orchestration/model/orchestrationPrompt";
import {
  detachSessionWorktree,
  listWorktrees,
  removeOrchestrationBranch,
  removeOrchestrationWorktree,
} from "../overlays/worktreeModel";
import {
  forgetHarnessSession,
  stopHarnessSession,
} from "../../integrations/harness";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import {
  applySessionCheckpoint,
  forgetSessionCheckpoint,
  flushSessionCheckpoint,
  notifyReviewChanged,
  sessionCheckpointCleanupSafe,
} from "./workspaceModelBridge";
import { pathKey } from "../../shared/lib/paths";
import { sameProjectPath } from "../../features/projects/model/recents";
import {
  flushSessionWrites,
  shouldPersistSession,
  upsertSession,
} from "../../features/sessions/data/sessionStore";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";

/** Integrates and removes an orchestration worker checkout. */
export function orchestrationWorkerCleanup(
  state: WorkspaceBtwCommandsState,
): Pick<OrchestrationHost, "integrateWorker" | "cleanupWorker"> {
  const {
    checkOpenWorktreeFiles,
    onStop,
    sessionsRef,
    setHistory,
    setSessions,
    setStoredLinkedSessions,
    t,
  } = state;

  return {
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
  };
}
