import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";

import { invoke } from "../../platform/tauri/invoke";
import {
  orchestrationCheckoutCwd,
  orchestrationProjectCwd,
  workspaceIdentity,
} from "../../features/orchestration/model/orchestration";
import type { OrchestrationHost } from "../../features/orchestration/model/orchestrationPrompt";
import {
  createOrchestrationWorktree,
  listWorktrees,
  orchestrationWorktreeBranchName,
} from "../overlays/worktreeModel";
import { bindHarnessSession } from "../../integrations/harness";
import {
  mergeModelSettings,
  resolveModel,
} from "../../features/sessions/model/models";
import { pathKey } from "../../shared/lib/paths";
import { sameProjectPath } from "../../features/projects/model/recents";
import {
  newSession,
  sessionWorkCwd,
} from "../../features/sessions/model/session";
import {
  getSession,
  upsertSession,
} from "../../features/sessions/data/sessionStore";

/** Creates or adopts the checkout and session for one orchestration worker. */
export function orchestrationWorkerLaunch(
  state: WorkspaceBtwCommandsState,
): Pick<OrchestrationHost, "createWorker"> {
  const { sessionsRef, setSessions, t } = state;

  return {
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
  };
}
