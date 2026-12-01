/** Constructors for tabs, panes, and the file-tab sources they hold. */
import { defaultTerminalTitle } from "../../terminal/model/terminalTab";
import type { GitFileDiffKind } from "../../../platform/tauri/fs";
import type { ReleaseNotesTabSource } from "./releaseNotes";
import type {
  AgentTabSource,
  CommitTabSource,
  EditorPane,
  FilePaneTab,
  WorkspaceTab,
} from "./workspaceLayoutTypes";
import { isTerminalTab } from "./workspaceLayoutPanes";
import { leaf } from "./workspaceLayoutTree";

export function newTab(sessionId: string): WorkspaceTab {
  return {
    kind: "session",
    id: crypto.randomUUID(),
    layout: leaf(sessionId),
    focusedId: sessionId,
    editorPanes: [],
    terminalPanes: [],
  };
}

/** Keep the tab's identity and group; replace its contents with one session leaf. */
export function resetTabToSession(
  tab: WorkspaceTab,
  sessionId: string,
): WorkspaceTab {
  return {
    ...tab,
    layout: leaf(sessionId),
    focusedId: sessionId,
    editorPanes: [],
    terminalPanes: [],
    diffOpen: false,
    diffFocused: false,
  };
}

export function newFileTab(
  path: string,
  cwd: string,
  review = false,
  changeKind?: GitFileDiffKind,
  projectCwd?: string,
): FilePaneTab {
  return {
    id: crypto.randomUUID(),
    path,
    cwd,
    ...(projectCwd && projectCwd !== cwd ? { projectCwd } : {}),
    ...(review ? { review: true } : {}),
    ...(changeKind ? { changeKind } : {}),
  };
}

export function newChangesTab(
  cwd: string,
  focusPath?: string,
  focusKind?: GitFileDiffKind,
  projectCwd?: string,
): FilePaneTab {
  return {
    id: crypto.randomUUID(),
    path: focusPath || cwd,
    cwd,
    ...(projectCwd && projectCwd !== cwd ? { projectCwd } : {}),
    review: true,
    changes: true,
    ...(focusKind ? { changeKind: focusKind } : {}),
  };
}

export function newSessionChangesTab(
  cwd: string,
  sessionId: string,
  focusPath?: string,
  projectCwd?: string,
): FilePaneTab {
  return {
    id: crypto.randomUUID(),
    path: focusPath || cwd,
    cwd,
    ...(projectCwd && projectCwd !== cwd ? { projectCwd } : {}),
    review: true,
    sessionChanges: { sessionId },
  };
}

export function newCommitTab(
  cwd: string,
  commit: CommitTabSource,
  projectCwd?: string,
): FilePaneTab {
  return {
    id: crypto.randomUUID(),
    path: `commit:${commit.sha}`,
    cwd,
    ...(projectCwd && projectCwd !== cwd ? { projectCwd } : {}),
    commit,
  };
}

export function newPlanTab(
  sessionId: string,
  blockId: string,
  title: string,
  cwd: string,
): FilePaneTab {
  return {
    id: crypto.randomUUID(),
    path: `plan:${blockId}`,
    cwd,
    plan: { sessionId, blockId, title },
  };
}

export function newReleaseNotesWorkspaceTab(
  releaseNotes: ReleaseNotesTabSource,
): WorkspaceTab {
  const file: FilePaneTab = {
    id: crypto.randomUUID(),
    path: `release-notes:${releaseNotes.version}`,
    cwd: "~",
    releaseNotes,
  };
  const pane = newEditorPane(file);
  return {
    kind: "session",
    id: crypto.randomUUID(),
    layout: leaf(pane.id),
    focusedId: pane.id,
    editorPanes: [pane],
    terminalPanes: [],
  };
}

/** Create a top-level workspace tab whose first and only pane is this file. */
export function newEditorWorkspaceTab(file: FilePaneTab): WorkspaceTab {
  const pane = newEditorPane(file);
  return {
    kind: "session",
    id: crypto.randomUUID(),
    layout: leaf(pane.id),
    focusedId: pane.id,
    editorPanes: [pane],
    terminalPanes: [],
  };
}

export function newAgentTab(
  title: string,
  cwd: string,
  agent: AgentTabSource,
): FilePaneTab {
  return { id: crypto.randomUUID(), path: title, cwd, agent };
}

export function newTerminalFile(
  cwd: string,
  title?: string,
  projectCwd?: string,
): FilePaneTab {
  return {
    id: crypto.randomUUID(),
    path: title ?? defaultTerminalTitle(cwd),
    cwd,
    ...(projectCwd && projectCwd !== cwd ? { projectCwd } : {}),
    terminal: true,
  };
}

export function newTerminalWorkspaceTab(file: FilePaneTab): WorkspaceTab {
  const pane = newEditorPane(file);
  return {
    kind: "session",
    id: crypto.randomUUID(),
    layout: leaf(pane.id),
    focusedId: pane.id,
    editorPanes: [],
    terminalPanes: [pane],
  };
}

export function nextTerminalTitleFromFiles(
  files: Iterable<FilePaneTab>,
  cwd: string,
): string {
  const base = defaultTerminalTitle(cwd);
  const taken = new Set<string>();
  for (const file of files) {
    if (isTerminalTab(file)) taken.add(file.path);
  }
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base} ${index}`)) index += 1;
  return `${base} ${index}`;
}

export function nextTerminalTitle(tab: WorkspaceTab, cwd: string): string {
  return nextTerminalTitleFromFiles(
    (tab.terminalPanes ?? []).flatMap((pane) => pane.files),
    cwd,
  );
}

export function newEditorPane(file: FilePaneTab): EditorPane {
  return {
    id: crypto.randomUUID(),
    files: [file],
    activeFileId: file.id,
  };
}
