import { useEffect } from "react";
import type { WorkspaceMode } from "../model/session";
import { useProjectBranchesState } from "../../source-control/hooks/useProjectBranches";

type Options = {
  executionCwd: string;
  draftWorkspace: boolean;
  enabled: boolean;
  busy: boolean;
  worktreeBase?: string;
  branch?: string;
  workspaceMode?: WorkspaceMode;
  onWorktreeBaseChange?: (base: string) => void;
};

/**
 * Resolves the base a draft worktree starts from. A `HEAD` placeholder follows
 * the checked-out branch until the picker has a concrete commit to show.
 */
export function useComposerWorktreeBase({
  executionCwd,
  draftWorkspace,
  enabled,
  busy,
  worktreeBase,
  branch,
  workspaceMode,
  onWorktreeBaseChange,
}: Options) {
  const { branches } = useProjectBranchesState(
    executionCwd,
    draftWorkspace && enabled && !busy,
  );
  const currentBranch = branches?.current;
  const resolvedWorktreeBase =
    worktreeBase && worktreeBase !== "HEAD"
      ? worktreeBase
      : branch || currentBranch || worktreeBase || undefined;

  useEffect(() => {
    if (
      draftWorkspace &&
      workspaceMode === "worktree" &&
      worktreeBase === "HEAD" &&
      currentBranch
    ) {
      onWorktreeBaseChange?.(currentBranch);
    }
  }, [
    currentBranch,
    draftWorkspace,
    onWorktreeBaseChange,
    workspaceMode,
    worktreeBase,
  ]);

  return resolvedWorktreeBase;
}
