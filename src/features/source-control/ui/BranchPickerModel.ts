import type { GitBranchInfo } from "../../../platform/tauri/fs";

export type Props = {
  cwd: string;
  branch?: string;
  enabled?: boolean;
  worktree?: boolean;
  initialOpen?: boolean;
  onDismiss?: () => void;
  onChange?: () => void;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  /** The composer box, so the menu opens above the whole input, not the chip. */
  placementAnchor?: { current: HTMLElement | null };
  popoverSide?: "top" | "bottom";
};

export const MENU_WIDTH = 280;
export const MENU_MIN_HEIGHT = 180;
export const MENU_MAX_HEIGHT = 280;

export type CreateRow = { kind: "create"; name: string };
export type BranchRow = { kind: "branch"; branch: GitBranchInfo };
export type Row = CreateRow | BranchRow;

export type PendingSwitch =
  | { kind: "create"; name: string }
  | { kind: "checkout"; name: string; remote: string | null };

/** Local and remote branches matching the search text, marking the current one. */
export function branchRows(
  branches: readonly GitBranchInfo[],
  query: string,
  selected: string | null | undefined,
): BranchRow[] {
  const name = query.trim();
  const needle = name.toLowerCase();
  const filtered = needle
    ? branches.filter((entry) => {
        const hay = entry.remote
          ? `${entry.name} ${entry.remote}`
          : entry.name;
        return hay.toLowerCase().includes(needle);
      })
    : branches;
  return filtered.map((entry) => ({
    kind: "branch" as const,
    branch: {
      ...entry,
      current: entry.name === selected && !entry.remote,
    },
  }));
}

/** The create row is absent when the typed name is already a local branch. */
export function createRowFor(
  query: string,
  branches: readonly GitBranchInfo[],
): CreateRow | null {
  const name = query.trim();
  const taken = branches.some(
    (entry) => !entry.remote && entry.name === name,
  );
  return taken ? null : { kind: "create", name };
}
