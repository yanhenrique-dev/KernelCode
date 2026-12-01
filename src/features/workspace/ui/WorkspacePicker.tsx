import { useCallback, useEffect, useRef, useState } from "react";
import { useProjectBranchesState } from "../../source-control/hooks/useProjectBranches";
import { WorkspaceModePicker } from "./WorkspaceModePicker";
import { WorktreeBasePicker } from "./WorktreeBasePicker";
import type { WorkspaceMode, Worktree } from "./workspacePickerTypes";

export {
  WORKSPACE_MODE_SHORTCUT,
  isWorkspaceModeShortcut,
} from "./workspacePickerShortcut";
export { WorkspaceIdentity } from "./WorkspaceIdentity";
export { WorktreeBasePicker } from "./WorktreeBasePicker";

export function WorkspacePicker({
  cwd,
  mode,
  base,
  enabled = true,
  onModeChange,
  onBaseChange,
  onSelectWorktree,
  onOpenSettings,
  onClose,
  onOpenChange,
  popoverSide = "top",
  initialPicker,
}: {
  initialPicker?: "workspace" | "base";
  cwd: string;
  mode: WorkspaceMode;
  base?: string;
  enabled?: boolean;
  onModeChange: (mode: WorkspaceMode, base?: string) => void;
  onBaseChange: (base: string) => void;
  onSelectWorktree?: (tree: Worktree) => Promise<void>;
  onOpenSettings?: () => void;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  popoverSide?: "top" | "bottom";
}) {
  const [modeOpen, setModeOpen] = useState(false);
  const [baseOpen, setBaseOpen] = useState(false);
  const reportMode = useCallback((open: boolean) => setModeOpen(open), []);
  const reportBase = useCallback((open: boolean) => setBaseOpen(open), []);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    onOpenChange?.(modeOpen || baseOpen);
  }, [modeOpen, baseOpen, onOpenChange]);
  // Only the unmount should report a close; a new callback identity must not
  // replay it on every parent render.
  useEffect(() => () => onOpenChangeRef.current?.(false), []);
  const { branches, settled } = useProjectBranchesState(
    cwd,
    enabled && !!cwd && cwd !== "~",
  );
  const resolvedBase = base || branches?.current || undefined;
  const effectiveBase = resolvedBase || "HEAD";

  return (
    <>
      <WorkspaceModePicker
        initialOpen={initialPicker === "workspace"}
        cwd={cwd}
        mode={mode}
        enabled={enabled && !!resolvedBase}
        onChange={(next) =>
          onModeChange(next, next === "worktree" ? effectiveBase : undefined)
        }
        onSelectWorktree={onSelectWorktree}
        onOpenSettings={onOpenSettings}
        onClose={onClose}
        onOpenChange={reportMode}
        popoverSide={popoverSide}
      />
      {mode === "worktree" ? (
        <WorktreeBasePicker
          initialOpen={initialPicker === "base"}
          branches={branches?.branches ?? []}
          selected={effectiveBase}
          loading={!settled}
          enabled={enabled && !!branches}
          onChange={onBaseChange}
          onClose={onClose}
          onOpenChange={reportBase}
          popoverSide={popoverSide}
        />
      ) : null}
    </>
  );
}
