/** Terminal panes live in their own leaves, never in a file pane tab strip. */
import type {
  EditorPane,
  FilePaneTab,
  WorkspaceTab,
} from "./workspaceLayoutTypes";
import { isTerminalTab } from "./workspaceLayoutPanes";
import { newEditorPane } from "./workspaceLayoutFactories";
import { replaceLeafId, splitPane } from "./workspaceLayoutTree";

/** Move terminal tabs out of file panes so the two never share a tab strip. */
export function isolateTerminalPanes(tab: WorkspaceTab): WorkspaceTab {
  const existingTerminals = tab.terminalPanes ?? [];
  const mixed = tab.editorPanes.some((pane) => pane.files.some(isTerminalTab));
  if (!mixed && tab.terminalPanes) return tab;

  let layout = tab.layout;
  let focusedId = tab.focusedId;
  const editorPanes: EditorPane[] = [];
  const terminalPanes = [...existingTerminals];

  for (const pane of tab.editorPanes) {
    const files = pane.files.filter((file) => !isTerminalTab(file));
    const terminals = pane.files.filter(isTerminalTab);
    if (files.length > 0) {
      editorPanes.push({
        ...pane,
        files,
        activeFileId: files.some((file) => file.id === pane.activeFileId)
          ? pane.activeFileId
          : files[0].id,
      });
    }
    if (terminals.length === 0) continue;
    if (files.length === 0) {
      terminalPanes.push({ ...pane, files: terminals });
      continue;
    }
    const split: EditorPane = {
      id: crypto.randomUUID(),
      files: terminals,
      activeFileId: terminals.some((file) => file.id === pane.activeFileId)
        ? pane.activeFileId
        : terminals[0].id,
    };
    terminalPanes.push(split);
    layout = splitPane(layout, pane.id, "down", split.id);
    if (pane.id === tab.focusedId && split.activeFileId === pane.activeFileId) {
      focusedId = split.id;
    }
  }

  return { ...tab, layout, focusedId, editorPanes, terminalPanes };
}

/** Open a terminal in its own pane. Files never share this tab strip. */
export function openTerminalTab(
  tab: WorkspaceTab,
  file: FilePaneTab,
  occupyPaneId?: string,
): WorkspaceTab {
  tab = isolateTerminalPanes(tab);
  const occupying =
    occupyPaneId &&
    !tab.editorPanes.some((pane) => pane.id === occupyPaneId) &&
    !tab.terminalPanes.some((pane) => pane.id === occupyPaneId);
  if (occupying && occupyPaneId) {
    const pane = newEditorPane(file);
    return {
      ...tab,
      layout: replaceLeafId(tab.layout, occupyPaneId, pane.id),
      focusedId: pane.id,
      diffFocused: false,
      terminalPanes: [...tab.terminalPanes, pane],
    };
  }

  const focusedPane = tab.terminalPanes.find(
    (pane) => pane.id === tab.focusedId,
  );
  const targetPane = focusedPane ?? tab.terminalPanes[0];
  if (targetPane) {
    return {
      ...tab,
      focusedId: targetPane.id,
      diffFocused: false,
      terminalPanes: tab.terminalPanes.map((pane) =>
        pane.id === targetPane.id
          ? {
              ...pane,
              files: [...pane.files, file],
              activeFileId: file.id,
            }
          : pane,
      ),
    };
  }

  const pane = newEditorPane(file);
  return {
    ...tab,
    layout: splitPane(tab.layout, tab.focusedId, "down", pane.id),
    focusedId: pane.id,
    diffFocused: false,
    terminalPanes: [pane],
  };
}
