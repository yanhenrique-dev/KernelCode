import {
  closeLeaf,
  leaf,
  leafIds,
  placeLayout,
  replacePaneWithLayout,
  type PaneEdge,
  type WorkspaceTab,
} from "./layout";
import { type Session } from "../../sessions/model/session";

/**
 * Whole-tab placement: merge one tab's split tree into another, detach one
 * pane as a new tab, and splice group segments back into the tab order.
 */

/**
 * Drop a complete workspace tab onto a pane edge. Its split tree and surface
 * panes move together, and the source title tab is removed.
 */
export function applyPlaceTabOnPane({
  tabs,
  sessions,
  sourceTabId,
  targetId,
  edge,
  replaceTarget,
}: {
  tabs: WorkspaceTab[];
  sessions: Session[];
  sourceTabId: string;
  targetId: string;
  edge: PaneEdge;
  replaceTarget: boolean;
}): {
  tabs: WorkspaceTab[];
  sessions: Session[];
  activeTabId: string;
  focusedId: string;
} | null {
  const source = tabs.find((tab) => tab.id === sourceTabId);
  const target = tabs.find((tab) => leafIds(tab.layout).includes(targetId));
  if (!source || !target || source.id === target.id) return null;

  const targetIds = new Set(leafIds(target.layout));
  if (leafIds(source.layout).some((id) => targetIds.has(id))) return null;

  const layout = replaceTarget
    ? replacePaneWithLayout(target.layout, targetId, source.layout)
    : placeLayout(target.layout, source.layout, targetId, edge);
  const merged: WorkspaceTab = {
    ...target,
    layout,
    focusedId: source.focusedId,
    editorPanes: [...target.editorPanes, ...source.editorPanes],
    terminalPanes: [
      ...(target.terminalPanes ?? []),
      ...(source.terminalPanes ?? []),
    ],
    diffFocused: false,
  };
  const nextTabs = tabs
    .filter((tab) => tab.id !== source.id)
    .map((tab) => (tab.id === target.id ? merged : tab));
  const nextSessions = replaceTarget
    ? sessions.filter((session) => session.id !== targetId)
    : sessions;

  return {
    tabs: nextTabs,
    sessions: nextSessions,
    activeTabId: target.id,
    focusedId: source.focusedId,
  };
}

/**
 * Extract one leaf from a split workspace and turn it into a title tab.
 * Surface pane metadata moves with editor and terminal leaves.
 */
export function applyDetachPaneToTab({
  tabs,
  paneId,
  targetTabId,
  position,
  createTabId = () => crypto.randomUUID(),
}: {
  tabs: WorkspaceTab[];
  paneId: string;
  targetTabId: string;
  position: "before" | "after";
  createTabId?: () => string;
}): {
  tabs: WorkspaceTab[];
  activeTabId: string;
  focusedId: string;
} | null {
  const sourceIndex = tabs.findIndex((tab) =>
    leafIds(tab.layout).includes(paneId),
  );
  const source = tabs[sourceIndex];
  if (!source || leafIds(source.layout).length < 2) return null;

  const remaining = closeLeaf(source, paneId);
  if (!remaining) return null;

  const editorPane = source.editorPanes.find((pane) => pane.id === paneId);
  const terminalPane = (source.terminalPanes ?? []).find(
    (pane) => pane.id === paneId,
  );
  const nextSource: WorkspaceTab = {
    ...remaining,
    editorPanes: source.editorPanes.filter((pane) => pane.id !== paneId),
    terminalPanes: (source.terminalPanes ?? []).filter(
      (pane) => pane.id !== paneId,
    ),
  };
  const withoutDetached = tabs.map((tab, index) =>
    index === sourceIndex ? nextSource : tab,
  );
  const targetIndex = withoutDetached.findIndex(
    (tab) => tab.id === targetTabId,
  );
  if (targetIndex < 0) return null;

  const insertAt = targetIndex + (position === "after" ? 1 : 0);
  const keepsSourceGroup =
    !!source.groupId &&
    (withoutDetached[insertAt - 1]?.groupId === source.groupId ||
      withoutDetached[insertAt]?.groupId === source.groupId);
  const detached: WorkspaceTab = {
    kind: "session",
    id: createTabId(),
    layout: leaf(paneId),
    focusedId: paneId,
    editorPanes: editorPane ? [editorPane] : [],
    terminalPanes: terminalPane ? [terminalPane] : [],
    diffOpen: false,
    diffFocused: false,
    ...(keepsSourceGroup ? { groupId: source.groupId } : {}),
  };
  const nextTabs = withoutDetached.slice();
  nextTabs.splice(insertAt, 0, detached);
  return { tabs: nextTabs, activeTabId: detached.id, focusedId: paneId };
}

export function replaceGroupInTabOrder(
  allIds: string[],
  startIndex: number,
  length: number,
  newGroupIds: string[],
): string[] {
  const next = allIds.slice();
  next.splice(startIndex, length, ...newGroupIds);
  return next;
}
