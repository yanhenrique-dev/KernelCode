import { useEffect } from "react";

import type { WorkspaceBtwCommandsState } from "./useWorkspaceBtwCommands";
import { useCliLaunch } from "../hooks/useCliLaunch";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { invoke } from "../../platform/tauri/invoke";
import { createWorktree, listWorktrees } from "../overlays/worktreeModel";
import { logError } from "../../shared/lib/log";

/** Pushes session changes to the engine and answers CLI launch requests. */
export function useWorkspaceOrchestrationCli(state: WorkspaceBtwCommandsState) {
  const {
    ensureOpenSession,
    flushHarnessEvents,
    launchSession,
    monoCompletionBatches,
    onRemoveHistorySession,
    onSaveDraft,
    onStop,
    removingSessionIds,
    sessions,
    sessionsRef,
    setSessions,
    submitSession,
    switchingWorktrees,
    turnGen,
  } = state;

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
}
