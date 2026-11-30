import {
  findSurfacePane,
  leafIds,
  movePane,
  surfacePanes,
  withSurfacePanes,
  type PaneEdge,
  type WorkspaceTab,
} from "./layout";
import { applyGroupedReorder } from "./tabGroups";
import { mergeOrderedSubset, orderByIds } from "../../../shared/lib/reorder";

/** Reorder the visible tabs, keeping hidden groups and tabs in place. */
export function reorderWorkspaceTabs(
  tabs: WorkspaceTab[],
  ids: string[],
  movedId: string | undefined,
  projectOfTab: (id: string) => string | undefined,
): WorkspaceTab[] {
  const visibleIds = new Set(ids);
  const visibleTabs = tabs.filter((tab) => visibleIds.has(tab.id));
  if (movedId) {
    const reordered = applyGroupedReorder(
      visibleTabs,
      ids,
      movedId,
      projectOfTab,
    );
    return reordered ? mergeOrderedSubset(tabs, reordered) : tabs;
  }
  return mergeOrderedSubset(tabs, orderByIds(visibleTabs, ids));
}

/** Reorder the files inside one editor or terminal pane. */
export function reorderPaneFiles(
  tabs: WorkspaceTab[],
  paneId: string,
  ids: string[],
): WorkspaceTab[] {
  return tabs.map((tab) => {
    const found = findSurfacePane(tab, paneId);
    if (!found) return tab;
    return withSurfacePanes(
      tab,
      found.kind,
      surfacePanes(tab, found.kind).map((pane) =>
        pane.id === paneId
          ? { ...pane, files: orderByIds(pane.files, ids) }
          : pane,
      ),
    );
  });
}

/** Move a pane next to another one, focusing the pane that moved. */
export function movePaneInTabs(
  tabs: WorkspaceTab[],
  fromId: string,
  toId: string,
  edge: PaneEdge,
): WorkspaceTab[] {
  return tabs.map((tab) =>
    leafIds(tab.layout).includes(fromId)
      ? {
          ...tab,
          layout: movePane(tab.layout, fromId, toId, edge),
          focusedId: fromId,
        }
      : tab,
  );
}
