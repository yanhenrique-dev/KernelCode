/** Workspace-wide file collection, drop, and workspace-mode preview opening. */
import { pathKey } from "../../../shared/lib/paths";
import type {
  EditorPane,
  FilePaneTab,
  WorkspaceTab,
} from "./workspaceLayoutTypes";
import {
  editorTabKey,
  isFilesystemTab,
  previewWorkspaceFile,
} from "./workspaceLayoutPanes";
import { firstLeafId, removePane, siblingLeafId } from "./workspaceLayoutTree";
import { openEditorTab } from "./workspaceLayoutOpen";

export function openWorkspaceFile(
  tabs: WorkspaceTab[],
  file: FilePaneTab,
  created: WorkspaceTab,
  insert: (tabs: WorkspaceTab[], tab: WorkspaceTab) => WorkspaceTab[],
  pin = false,
): { tabs: WorkspaceTab[]; tabId: string; paneId?: string } {
  const key = editorTabKey(file);
  const project = pathKey(file.projectCwd ?? file.cwd);
  const existing = tabs
    .flatMap((tab) => tab.editorPanes.map((pane) => ({ tab, pane })))
    .find(({ pane }) => pane.files.some((open) => editorTabKey(open) === key));
  const hit =
    existing?.tab ??
    (pin
      ? undefined
      : tabs.find((tab) => {
          const open = previewWorkspaceFile(tab);
          return !!open && pathKey(open.projectCwd ?? open.cwd) === project;
        }));
  if (!hit) return { tabs: insert(tabs, created), tabId: created.id };
  return {
    tabs: tabs.map((tab) =>
      tab === hit ? openEditorTab(tab, file, { pin }) : tab,
    ),
    tabId: hit.id,
    paneId: existing?.pane.id ?? hit.editorPanes[0].id,
  };
}

/** Every file open in editor or terminal panes across the given tabs. */
export function filesInWorkspaceTabs(
  tabs: readonly WorkspaceTab[],
): FilePaneTab[] {
  return tabs.flatMap((tab) => [
    ...tab.editorPanes.flatMap((pane) => pane.files),
    ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
  ]);
}

/** Drop files matching the predicate, removing editor panes left empty. */
export function dropOpenFiles(
  tab: WorkspaceTab,
  shouldDrop: (path: string) => boolean,
): WorkspaceTab {
  let layout = tab.layout;
  let focusedId = tab.focusedId;
  const editorPanes: EditorPane[] = [];
  for (const pane of tab.editorPanes) {
    const files = pane.files.filter(
      (file) => !isFilesystemTab(file) || !shouldDrop(file.path),
    );
    if (files.length === 0) {
      const sibling = siblingLeafId(layout, pane.id);
      const withoutPane = removePane(layout, pane.id);
      if (!withoutPane) {
        // This pane is the tab's only leaf, so removing it would leave a
        // layout with nothing to render. Keep the file instead; the tab
        // closes through the normal close path.
        editorPanes.push(pane);
        continue;
      }
      layout = withoutPane;
      if (focusedId === pane.id) focusedId = sibling ?? firstLeafId(withoutPane);
      continue;
    }
    editorPanes.push({
      ...pane,
      files,
      activeFileId: files.some((file) => file.id === pane.activeFileId)
        ? pane.activeFileId
        : files[0].id,
    });
  }
  return { ...tab, layout, focusedId, editorPanes };
}
