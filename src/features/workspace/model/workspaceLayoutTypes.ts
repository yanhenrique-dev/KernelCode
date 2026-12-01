/**
 * Data model for the workspace split tree and the tabs that render it.
 * Types only: the operations live in the sibling `workspaceLayout*` modules.
 */
import type { ReleaseNotesTabSource } from "./releaseNotes";
import type { GitFileDiffKind } from "../../../platform/tauri/fs";
import type { HarnessId } from "../../sessions/model/session";

/**
 * Split tree for a tab. Same-direction splits share a group so
 * new panes divide space equally until the user drags a sash.
 * Panes can be dragged onto another pane's edge: same-axis
 * siblings reorder, a perpendicular edge nests a new split, and
 * a drop in another group relocates the leaf there. Session cards
 * from the sidebar use the same edges to open or move a chat into
 * that pane. cmd-d splits right, shift-cmd-d splits down,
 * cmd-opt-arrows move focus to the adjacent pane.
 */

export type SplitDir = "right" | "down";
export type FocusDir = "left" | "right" | "up" | "down";

export type LayoutNode =
  | { type: "leaf"; id: string }
  | {
      type: "split";
      id: string;
      dir: SplitDir;
      children: LayoutNode[];
      sizes: number[];
    };

export type PlanTabSource = {
  sessionId: string;
  blockId: string;
  title: string;
};

export type CommitTabSource = {
  sha: string;
  shortSha: string;
  subject: string;
};

/** One orchestration worker, opened for inspection beside its lead. */
export type AgentTabSource = {
  sessionId: string;
  leadId: string;
  harness: HarnessId;
};

export type SessionChangesSource = {
  sessionId: string;
};

export type FilePaneTab = {
  id: string;
  path: string;
  cwd: string;
  /** Owning project when cwd points at one of its linked worktrees. */
  projectCwd?: string;
  plan?: PlanTabSource;
  releaseNotes?: ReleaseNotesTabSource;
  review?: boolean;
  /** Single working-tree review of every changed file (unified diff). */
  changes?: boolean;
  /** Which side of a staged/unstaged path was selected in source control. */
  changeKind?: GitFileDiffKind;
  /** Read-only diff built from one session's captured before/after snapshots. */
  sessionChanges?: SessionChangesSource;
  /** Historical commit review (unified diff, read-only). */
  commit?: CommitTabSource;
  /** Read-only transcript of an orchestration worker. Live only — not persisted. */
  agent?: AgentTabSource;
  terminal?: boolean;
  /** Foreground command when it isn't the shell. Live only — not persisted. */
  foreground?: string;
  /** Temporary tab: the next preview open in its pane replaces it. */
  preview?: boolean;
};

export type EditorPane = {
  id: string;
  files: FilePaneTab[];
  activeFileId: string;
};

export type SurfaceKind = "editor" | "terminal";

export type WorkspaceTab = {
  kind: "session";
  id: string;
  layout: LayoutNode;
  focusedId: string;
  editorPanes: EditorPane[];
  terminalPanes: EditorPane[];
  diffOpen?: boolean;
  diffFocused?: boolean;
  /** Explicit tab group; absent means ungrouped. */
  groupId?: string;
};
