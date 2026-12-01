/**
 * Open editor and review tabs inside a workspace tab, preserving preview
 * promotion, focus, and split placement.
 */
import type { GitFileDiffKind } from "../../../platform/tauri/fs";
import type {
  CommitTabSource,
  FilePaneTab,
  WorkspaceTab,
} from "./workspaceLayoutTypes";
import {
  editorTabKey,
  isChangesTab,
  isPreviewableTab,
  isReviewTab,
  isSessionChangesTab,
} from "./workspaceLayoutPanes";
import {
  newChangesTab,
  newCommitTab,
  newEditorPane,
  newSessionChangesTab,
} from "./workspaceLayoutFactories";
import { splitPaneRelative } from "./workspaceLayoutTree";
import {
  isolateTerminalPanes,
  openTerminalTab,
} from "./workspaceLayoutTerminal";

export type OpenEditorTabOptions = {
  /** Which side of the focused non-editor pane receives a new editor pane. */
  split?: "left" | "right";
  /** Open (or promote an existing tab) as permanent instead of preview. */
  pin?: boolean;
};

function withoutPreview(file: FilePaneTab): FilePaneTab {
  if (!file.preview) return file;
  const { preview: _preview, ...rest } = file;
  return rest;
}

/** Make a preview tab permanent. Returns `tab` unchanged when nothing matched. */
export function pinEditorFile(tab: WorkspaceTab, fileId: string): WorkspaceTab {
  let changed = false;
  const editorPanes = tab.editorPanes.map((pane) => {
    const file = pane.files.find((entry) => entry.id === fileId);
    if (!file?.preview) return pane;
    changed = true;
    return {
      ...pane,
      files: pane.files.map((entry) =>
        entry === file ? withoutPreview(entry) : entry,
      ),
    };
  });
  return changed ? { ...tab, editorPanes } : tab;
}

/** Focus an existing editor tab, or open it in the focused editor pane / a new split. */
export function openEditorTab(
  tab: WorkspaceTab,
  file: FilePaneTab,
  options: OpenEditorTabOptions = {},
): WorkspaceTab {
  if (file.terminal) return openTerminalTab(tab, file);
  tab = isolateTerminalPanes(tab);

  const key = editorTabKey(file);
  const existingPane = tab.editorPanes.find((pane) =>
    pane.files.some((entry) => editorTabKey(entry) === key),
  );
  const existingFile = existingPane?.files.find(
    (entry) => editorTabKey(entry) === key,
  );
  if (existingPane && existingFile) {
    return {
      ...tab,
      focusedId: existingPane.id,
      diffFocused: false,
      editorPanes: tab.editorPanes.map((pane) =>
        pane.id === existingPane.id
          ? {
              ...pane,
              files: options.pin
                ? pane.files.map((entry) =>
                    entry === existingFile
                      ? {
                          ...withoutPreview(entry),
                          ...(file.review
                            ? { changeKind: file.changeKind }
                            : {}),
                        }
                      : entry,
                  )
                : file.review
                  ? pane.files.map((entry) =>
                      entry === existingFile
                        ? { ...entry, changeKind: file.changeKind }
                        : entry,
                    )
                  : pane.files,
              activeFileId: existingFile.id,
            }
          : pane,
      ),
    };
  }

  file =
    isPreviewableTab(file) && !options.pin
      ? { ...file, preview: true }
      : withoutPreview(file);
  const focusedPane = tab.editorPanes.find((pane) => pane.id === tab.focusedId);
  const targetPane = focusedPane ?? tab.editorPanes[0];
  if (targetPane) {
    const previewIndex = file.preview
      ? targetPane.files.findIndex((entry) => entry.preview)
      : -1;
    const files =
      previewIndex >= 0
        ? targetPane.files.map((entry, index) =>
            index === previewIndex ? file : entry,
          )
        : [...targetPane.files, file];
    return {
      ...tab,
      focusedId: targetPane.id,
      diffFocused: false,
      editorPanes: tab.editorPanes.map((pane) =>
        pane.id === targetPane.id
          ? {
              ...pane,
              files,
              activeFileId: file.id,
            }
          : pane,
      ),
    };
  }

  const editorPane = newEditorPane(file);
  return {
    ...tab,
    layout: splitPaneRelative(
      tab.layout,
      tab.focusedId,
      "right",
      editorPane.id,
      options.split === "left",
    ),
    focusedId: editorPane.id,
    diffFocused: false,
    editorPanes: [editorPane],
  };
}

/** Focus this working copy's Changes tab, creating it if needed. */
export function openChangesTab(
  tab: WorkspaceTab,
  cwd: string,
  focusPath?: string,
  focusKind?: GitFileDiffKind,
  projectCwd?: string,
): WorkspaceTab {
  tab = isolateTerminalPanes(tab);
  const next = newChangesTab(cwd, focusPath, focusKind, projectCwd);
  const matches = (file: FilePaneTab) =>
    editorTabKey(file) === editorTabKey(next);
  const existingPane = tab.editorPanes.find((pane) => pane.files.some(matches));
  const existingFile = existingPane?.files.find(matches);

  if (existingPane && existingFile) {
    const { changeKind: _previousKind, ...rest } = existingFile;
    const updated = {
      ...rest,
      ...(focusPath ? { path: focusPath } : {}),
      ...(focusKind ? { changeKind: focusKind } : {}),
    };
    return {
      ...tab,
      focusedId: existingPane.id,
      diffFocused: false,
      editorPanes: tab.editorPanes.map((pane) =>
        pane.id === existingPane.id
          ? {
              ...pane,
              files: dropPerFileReviewTabs(pane.files, cwd).map((file) =>
                file.id === updated.id ? updated : file,
              ),
              activeFileId: updated.id,
            }
          : pane,
      ),
    };
  }

  const opened = openEditorTab(tab, next);
  return {
    ...opened,
    editorPanes: opened.editorPanes.map((pane) =>
      pane.files.some(matches)
        ? {
            ...pane,
            files: dropPerFileReviewTabs(pane.files, cwd),
            activeFileId: pane.files.find(matches)?.id ?? pane.activeFileId,
          }
        : pane,
    ),
  };
}

/** Focus one session's exact captured diff, creating a tab if needed. */
export function openSessionChangesTab(
  tab: WorkspaceTab,
  cwd: string,
  sessionId: string,
  focusPath?: string,
  projectCwd?: string,
  pin = false,
): WorkspaceTab {
  const next = newSessionChangesTab(cwd, sessionId, focusPath, projectCwd);
  const key = editorTabKey(next);
  const existingPane = tab.editorPanes.find((pane) =>
    pane.files.some((file) => editorTabKey(file) === key),
  );
  const existingFile = existingPane?.files.find(
    (file) => editorTabKey(file) === key,
  );
  if (!existingPane || !existingFile) return openEditorTab(tab, next, { pin });

  const focused = focusPath
    ? { ...existingFile, path: focusPath }
    : existingFile;
  const updated = pin ? withoutPreview(focused) : focused;
  return {
    ...tab,
    focusedId: existingPane.id,
    diffFocused: false,
    editorPanes: tab.editorPanes.map((pane) =>
      pane.id === existingPane.id
        ? {
            ...pane,
            files: pane.files.map((file) =>
              file.id === updated.id ? updated : file,
            ),
            activeFileId: updated.id,
          }
        : pane,
    ),
  };
}

/** Focus a historical commit's unified diff, creating the tab if needed. */
export function openCommitTab(
  tab: WorkspaceTab,
  cwd: string,
  commit: CommitTabSource,
  projectCwd?: string,
  pin = false,
): WorkspaceTab {
  return openEditorTab(tab, newCommitTab(cwd, commit, projectCwd), { pin });
}

function dropPerFileReviewTabs(
  files: FilePaneTab[],
  cwd: string,
): FilePaneTab[] {
  return files.filter(
    (file) =>
      file.cwd !== cwd ||
      !isReviewTab(file) ||
      isChangesTab(file) ||
      isSessionChangesTab(file),
  );
}
