import {
  closeLeaf,
  firstLeafId,
  leaf,
  leafIds,
  placePane,
  replaceLeafId,
  splitPane,
  type PaneEdge,
  type WorkspaceTab,
} from "./layout";
import { type Session } from "../../sessions/model/session";
import {
  planWorkspaceTabClose,
  type WorkspaceTabCloseScope,
} from "./workspaceTabGroupsClose";

/**
 * Session-level pane moves: focus another open chat, add a chat beside a
 * file-only tab, and place a dropped session on a pane edge.
 */

/** Show another session in the focused pane without changing the active tab. */
export function switchSessionInTab(
  tabs: readonly WorkspaceTab[],
  activeTabId: string,
  currentSessionId: string,
  targetSessionId: string,
): WorkspaceTab[] | null {
  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  if (!activeTab || activeTab.diffFocused) return null;
  if (activeTab.focusedId !== currentSessionId) return null;
  if (!leafIds(activeTab.layout).includes(currentSessionId)) return null;
  if (currentSessionId === targetSessionId) return null;

  const targetTab = tabs.find((tab) =>
    leafIds(tab.layout).includes(targetSessionId),
  );
  if (targetTab?.id === activeTabId) {
    return tabs.map((tab) =>
      tab.id === activeTabId
        ? { ...tab, focusedId: targetSessionId, diffFocused: false }
        : tab,
    );
  }

  return tabs.map((tab) => {
    if (tab.id === activeTabId) {
      return {
        ...tab,
        layout: replaceLeafId(tab.layout, currentSessionId, targetSessionId),
        focusedId: targetSessionId,
        diffFocused: false,
      };
    }
    if (tab.id === targetTab?.id) {
      return {
        ...tab,
        layout: replaceLeafId(tab.layout, targetSessionId, currentSessionId),
        focusedId:
          tab.focusedId === targetSessionId ? currentSessionId : tab.focusedId,
      };
    }
    return tab;
  });
}

/** Add a chat beside a file-only tab so an add-to-chat request has a target. */
export function openAddToChatSessionPane({
  tab,
  sessions,
  sessionId,
}: {
  tab: WorkspaceTab;
  sessions: readonly Pick<Session, "id">[];
  sessionId: string;
}): WorkspaceTab | null {
  const paneIds = leafIds(tab.layout);
  const sessionIds = new Set(sessions.map((session) => session.id));
  if (paneIds.some((id) => sessionIds.has(id))) return null;

  const sourceId = paneIds.includes(tab.focusedId)
    ? tab.focusedId
    : firstLeafId(tab.layout);
  return {
    ...tab,
    layout: splitPane(tab.layout, sourceId, "right", sessionId),
    focusedId: sessionId,
    diffFocused: false,
  };
}

/**
 * Drop a session onto a pane edge in the tab that owns `targetId`.
 * Already-open chats move; a blank target is replaced; a chat open
 * in another tab is relocated (that tab closes when it was the last leaf).
 */
export function applyPlaceSessionOnPane({
  tabs,
  sessions,
  sessionId,
  targetId,
  edge,
  replaceTarget,
  scope,
  createReplacement,
}: {
  tabs: WorkspaceTab[];
  sessions: Session[];
  sessionId: string;
  targetId: string;
  edge: PaneEdge;
  replaceTarget: boolean;
  scope: WorkspaceTabCloseScope;
  createReplacement: (seed: Session | undefined) => Session;
}): {
  tabs: WorkspaceTab[];
  sessions: Session[];
  activeTabId: string;
} | null {
  if (sessionId === targetId) return null;
  const targetIndex = tabs.findIndex((tab) =>
    leafIds(tab.layout).includes(targetId),
  );
  if (targetIndex < 0) return null;

  const targetTab = tabs[targetIndex];
  if (!targetTab) return null;
  const targetTabId = targetTab.id;
  let nextSessions = replaceTarget
    ? sessions.filter((session) => session.id !== targetId)
    : sessions;

  let nextTabs = tabs.map((tab, index) => {
    if (index !== targetIndex) return tab;
    const layout = replaceTarget
      ? replaceLeafId(tab.layout, targetId, sessionId)
      : placePane(tab.layout, sessionId, targetId, edge);
    return { ...tab, layout, focusedId: sessionId, diffFocused: false };
  });

  for (const tab of [...nextTabs]) {
    if (tab.id === targetTabId) continue;
    if (!leafIds(tab.layout).includes(sessionId)) continue;
    const tabIndex = nextTabs.findIndex((entry) => entry.id === tab.id);
    if (tabIndex < 0) continue;

    const closed = closeLeaf(tab, sessionId);
    if (closed) {
      nextTabs[tabIndex] = closed;
      continue;
    }

    const closePlan = planWorkspaceTabClose({
      tabs: nextTabs,
      sessions: nextSessions,
      closingTabId: tab.id,
      scope,
    });
    if (closePlan.action === "close") {
      nextTabs = nextTabs.filter((entry) => entry.id !== tab.id);
      continue;
    }

    const replacement = createReplacement(
      nextSessions.find((session) => session.id === sessionId),
    );
    nextSessions = [...nextSessions, replacement];
    nextTabs[tabIndex] = {
      ...tab,
      layout: leaf(replacement.id),
      focusedId: replacement.id,
      editorPanes: [],
      terminalPanes: [],
      diffOpen: false,
      diffFocused: false,
    };
  }

  return { tabs: nextTabs, sessions: nextSessions, activeTabId: targetTabId };
}
