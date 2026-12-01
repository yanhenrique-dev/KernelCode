/**
 * Tab/file classification, surface-pane lookup, and terminal metadata
 * updates. Everything here is a pure query or a copy-on-write patch.
 */
import {
  applyTerminalMeta,
  type TerminalMetaPatch,
} from "../../terminal/model/terminalTab";
import type { ReleaseNotesTabSource } from "./releaseNotes";
import type {
  AgentTabSource,
  CommitTabSource,
  EditorPane,
  FilePaneTab,
  PlanTabSource,
  SessionChangesSource,
  SurfaceKind,
  WorkspaceTab,
} from "./workspaceLayoutTypes";

export function surfacePanes(
  tab: WorkspaceTab,
  kind: SurfaceKind,
): EditorPane[] {
  return kind === "editor" ? tab.editorPanes : (tab.terminalPanes ?? []);
}

export function withSurfacePanes(
  tab: WorkspaceTab,
  kind: SurfaceKind,
  panes: EditorPane[],
): WorkspaceTab {
  return kind === "editor"
    ? { ...tab, editorPanes: panes }
    : { ...tab, terminalPanes: panes };
}

export function findSurfacePane(
  tab: WorkspaceTab,
  paneId: string,
): { kind: SurfaceKind; pane: EditorPane } | undefined {
  const editor = tab.editorPanes.find((pane) => pane.id === paneId);
  if (editor) return { kind: "editor", pane: editor };
  const terminal = (tab.terminalPanes ?? []).find((pane) => pane.id === paneId);
  if (terminal) return { kind: "terminal", pane: terminal };
}

export function isPlanTab(
  file: FilePaneTab,
): file is FilePaneTab & { plan: PlanTabSource } {
  return !!file.plan;
}

export function isReleaseNotesTab(
  file: FilePaneTab,
): file is FilePaneTab & { releaseNotes: ReleaseNotesTabSource } {
  return !!file.releaseNotes;
}

export function isCommitTab(
  file: FilePaneTab,
): file is FilePaneTab & { commit: CommitTabSource } {
  return !!file.commit;
}

export function isTerminalTab(file: FilePaneTab): boolean {
  return !!file.terminal;
}

export function isAgentTab(
  file: FilePaneTab,
): file is FilePaneTab & { agent: AgentTabSource } {
  return !!file.agent;
}

export function isVirtualDocumentTab(file: FilePaneTab): boolean {
  return (
    isPlanTab(file) ||
    isReleaseNotesTab(file) ||
    isCommitTab(file) ||
    isAgentTab(file)
  );
}

export function isFilesystemTab(file: FilePaneTab): boolean {
  return (
    !isTerminalTab(file) && !isVirtualDocumentTab(file) && !file.sessionChanges
  );
}

export function focusedFileTab(tab: WorkspaceTab): FilePaneTab | undefined {
  const pane =
    tab.editorPanes.find((entry) => entry.id === tab.focusedId) ??
    (tab.terminalPanes ?? []).find((entry) => entry.id === tab.focusedId);
  return pane?.files.find((file) => file.id === pane.activeFileId);
}

export function isReviewTab(file: FilePaneTab): boolean {
  return !!file.review && !isVirtualDocumentTab(file);
}

export function isChangesTab(file: FilePaneTab): boolean {
  return !!file.changes && isReviewTab(file);
}

export function isSessionChangesTab(
  file: FilePaneTab,
): file is FilePaneTab & { sessionChanges: SessionChangesSource } {
  return !!file.sessionChanges && isReviewTab(file);
}

export function editorTabKey(file: FilePaneTab): string {
  if (file.terminal) return `terminal:${file.id}`;
  if (file.agent) return `agent:${file.agent.sessionId}`;
  if (file.plan) return `plan:${file.plan.blockId}`;
  if (file.releaseNotes) return `release-notes:${file.releaseNotes.version}`;
  if (file.commit) return `commit:${file.cwd}:${file.commit.sha}`;
  if (file.sessionChanges)
    return `session-changes:${file.cwd}:${file.sessionChanges.sessionId}`;
  if (file.changes) return `changes:${file.cwd}`;
  return file.review ? `review:${file.path}` : `file:${file.path}`;
}

export function isPreviewableTab(file: FilePaneTab): boolean {
  return (
    !file.terminal &&
    !file.agent &&
    !file.plan &&
    !file.releaseNotes &&
    !file.changes
  );
}

export function previewWorkspaceFile(
  tab: WorkspaceTab,
): FilePaneTab | undefined {
  const [pane] = tab.editorPanes;
  if (
    tab.layout.type !== "leaf" ||
    tab.layout.id !== pane?.id ||
    tab.editorPanes.length !== 1 ||
    (tab.terminalPanes ?? []).length > 0 ||
    pane.files.length !== 1
  ) {
    return undefined;
  }
  return pane.files[0].preview ? pane.files[0] : undefined;
}

export function updateTerminalTab(
  tab: WorkspaceTab,
  fileId: string,
  patch: TerminalMetaPatch,
): WorkspaceTab {
  const panes = tab.terminalPanes ?? [];
  let changed = false;
  const terminalPanes = panes.map((pane) => {
    const files = pane.files.map((file) => {
      if (!file.terminal || file.id !== fileId) return file;
      const next = applyTerminalMeta(file, patch);
      if (next !== file) changed = true;
      return next;
    });
    return files === pane.files ? pane : { ...pane, files };
  });
  if (!changed) return tab;
  return withSurfacePanes(tab, "terminal", terminalPanes);
}
