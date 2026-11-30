import type { RefObject } from "react";
import type { ContextUsage } from "../model/contextUsage";
import type { WorkspaceMode } from "../model/session";
import type { RecentProject } from "../../projects/model/recents";
import type { Worktree } from "../../source-control/model/worktrees";
import { ComposerContextBar } from "./ComposerContextBar";

export type ComposerWorkspaceBarProps = {
  hidden: boolean;
  outside: boolean;
  project: {
    remote: boolean;
    hideProjectPicker: boolean;
    cwd: string;
    executionCwd: string;
    recents: RecentProject[];
    projectLogoPath?: string | null;
    enabled: boolean;
    worktreeRemoved: boolean;
    onCwdChange: (cwd: string) => void;
    onNewTerminal?: () => void;
  };
  worktree: {
    hideBranchPicker: boolean;
    draftWorkspace: boolean;
    workspaceMode?: WorkspaceMode;
    resolvedWorktreeBase?: string;
    busy: boolean;
    branch?: string;
    onWorkspaceModeChange?: (mode: WorkspaceMode, base?: string) => void;
    onWorktreeBaseChange?: (base: string) => void;
    onBranchChange?: () => void;
    onWorktreeChange?: (tree: Worktree) => Promise<void>;
    onManageWorktrees?: () => void;
  };
  context: {
    usage?: ContextUsage;
    compacting: boolean;
    compactSupported: boolean;
    onCompactContext?: () => boolean;
    anchor: RefObject<HTMLDivElement | null>;
  };
  onFocus: () => void;
};

/**
 * The project, workspace and context line above (or below) the prompt. Keeping
 * the mapping here leaves the composer with a single element to place.
 */
export function ComposerWorkspaceBar({
  hidden,
  outside,
  project,
  worktree,
  context,
  onFocus,
}: ComposerWorkspaceBarProps) {
  if (hidden) return null;

  return (
    <ComposerContextBar
      workspaceBarOutside={outside}
      remote={project.remote}
      hideProjectPicker={project.hideProjectPicker}
      cwd={project.cwd}
      executionCwd={project.executionCwd}
      recents={project.recents}
      projectLogoPath={project.projectLogoPath}
      enabled={project.enabled}
      onCwdChange={project.onCwdChange}
      onNewTerminal={project.onNewTerminal}
      worktreeRemoved={project.worktreeRemoved}
      hideBranchPicker={worktree.hideBranchPicker}
      draftWorkspace={worktree.draftWorkspace}
      onWorkspaceModeChange={worktree.onWorkspaceModeChange}
      onWorktreeBaseChange={worktree.onWorktreeBaseChange}
      workspaceMode={worktree.workspaceMode}
      resolvedWorktreeBase={worktree.resolvedWorktreeBase}
      busy={worktree.busy}
      branch={worktree.branch}
      onBranchChange={worktree.onBranchChange}
      onWorktreeChange={worktree.onWorktreeChange}
      onManageWorktrees={worktree.onManageWorktrees}
      onFocus={onFocus}
      context={context.usage}
      compacting={context.compacting}
      compactSupported={context.compactSupported}
      onCompactContext={context.onCompactContext}
      contextAnchor={context.anchor}
    />
  );
}
