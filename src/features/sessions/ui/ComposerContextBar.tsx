import { ContextMeter } from "./ContextMeter";
import { BranchPicker } from "../../source-control/ui/BranchPicker";
import { WorktreePicker } from "../../source-control/ui/WorktreePicker";
import {
  WorkspaceIdentity,
  WorkspacePicker,
} from "../../workspace/ui/WorkspacePicker";
import type { Worktree } from "../../source-control/model/worktrees";
import { CwdPicker } from "../../projects/ui/CwdPicker";
import type { RecentProject } from "../../projects/model/recents";
import type { ContextUsage } from "../model/contextUsage";
import type { RefObject } from "react";
import type { WorkspaceMode } from "../model/session";
import { pathKey } from "../../../shared/lib/paths";

export type ComposerContextBarProps = {
  workspaceBarOutside: boolean;
  remote: boolean;
  hideProjectPicker: boolean;
  cwd: string;
  executionCwd: string;
  recents: RecentProject[];
  projectLogoPath?: string | null;
  enabled: boolean;
  onCwdChange: (cwd: string) => void;
  onNewTerminal?: () => void;
  worktreeRemoved: boolean;
  hideBranchPicker: boolean;
  draftWorkspace: boolean;
  onWorkspaceModeChange?: (mode: WorkspaceMode, base?: string) => void;
  onWorktreeBaseChange?: (base: string) => void;
  workspaceMode?: WorkspaceMode;
  resolvedWorktreeBase?: string;
  busy: boolean;
  branch?: string;
  onBranchChange?: () => void;
  onWorktreeChange?: (tree: Worktree) => Promise<void>;
  onManageWorktrees?: () => void;
  /** Focuses the composer textarea, as each picker's close action did inline. */
  onFocus: () => void;
  context?: ContextUsage;
  compacting?: boolean;
  compactSupported: boolean;
  onCompactContext?: () => boolean;
  /** The composer box, so the context panel opens above the whole composer. */
  contextAnchor?: RefObject<HTMLDivElement | null>;
};

export function ComposerContextBar({
  workspaceBarOutside,
  remote,
  hideProjectPicker,
  cwd,
  executionCwd,
  recents,
  projectLogoPath,
  enabled,
  onCwdChange,
  onNewTerminal,
  worktreeRemoved,
  hideBranchPicker,
  draftWorkspace,
  onWorkspaceModeChange,
  onWorktreeBaseChange,
  workspaceMode,
  resolvedWorktreeBase,
  busy,
  branch,
  onBranchChange,
  onWorktreeChange,
  onManageWorktrees,
  onFocus,
  context,
  compacting = false,
  compactSupported,
  onCompactContext,
  contextAnchor,
}: ComposerContextBarProps) {
  return (
    <div
      data-composer-workspace-bar={workspaceBarOutside ? "" : undefined}
      className={`flex min-w-0 items-center gap-2.5 overflow-hidden ${
        workspaceBarOutside ? "pt-1.5 pr-[15px] pl-[15px]" : "px-3 pt-2.5"
      }`}
    >
      {!remote && !hideProjectPicker ? (
        <CwdPicker
          cwd={cwd}
          recents={recents}
          projectLogoPath={projectLogoPath}
          enabled={enabled}
          onCwdChange={onCwdChange}
          onNewTerminal={worktreeRemoved ? undefined : onNewTerminal}
          placementAnchor={contextAnchor}
          onClose={onFocus}
        />
      ) : null}
      {hideBranchPicker ? null : draftWorkspace &&
        onWorkspaceModeChange &&
        onWorktreeBaseChange ? (
        <>
          <WorkspacePicker
            cwd={executionCwd}
            mode={workspaceMode ?? "current"}
            base={resolvedWorktreeBase}
            enabled={enabled && !busy}
            onModeChange={onWorkspaceModeChange}
            onBaseChange={onWorktreeBaseChange}
            onSelectWorktree={onWorktreeChange}
            onOpenSettings={onManageWorktrees}
            onClose={onFocus}
          />
          {(workspaceMode ?? "current") === "current" ? (
            <BranchPicker
              cwd={executionCwd}
              branch={branch}
              enabled={enabled && !busy}
              onChange={onBranchChange}
              onClose={onFocus}
              placementAnchor={contextAnchor}
            />
          ) : null}
        </>
      ) : worktreeRemoved && onWorktreeChange ? (
        <WorktreePicker
          cwd={cwd}
          executionCwd={executionCwd}
          enabled={enabled && !busy}
          onSelect={onWorktreeChange}
          worktreeRemoved={worktreeRemoved}
          onBranchChange={onBranchChange}
          onManage={onManageWorktrees}
          onClose={onFocus}
        />
      ) : (
        <>
          {onWorktreeChange ? (
            <WorkspaceIdentity
              worktree={pathKey(cwd) !== pathKey(executionCwd)}
            />
          ) : null}
          <BranchPicker
            cwd={executionCwd}
            branch={branch}
            enabled={enabled && !busy}
            onChange={onBranchChange}
            onClose={onFocus}
            placementAnchor={contextAnchor}
          />
        </>
      )}
      <div className="ml-auto flex shrink-0 items-center">
        <ContextMeter
          usage={context}
          compacting={compacting}
          placementAnchor={contextAnchor}
          onCompact={
            compactSupported && !worktreeRemoved ? onCompactContext : undefined
          }
          compactDisabled={busy}
        />
      </div>
    </div>
  );
}
