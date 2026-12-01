import { pathKey } from "../../../shared/lib/paths";
import {
  reconcileProjectReturn,
  type ProjectReturnMemory,
} from "../../projects/model/projectReturn";
import {
  closeLeaf,
  isAgentTab,
  leafIds,
  type EditorPane,
  type FilePaneTab,
  type WorkspaceTab,
} from "./layout";
import type { WorkspaceSnapshot } from "./workspaceSnapshotTypes";

/**
 * Agent tabs watch a live worker, and a run does not outlive the window that
 * started it. Commands tabs only mirror a session that will be read again on
 * restore. Dropping either here instead of in `sanitizeFile` keeps a stale tab
 * from stranding an empty pane and costing the whole workspace tab on restore.
 */
export function withoutLiveTabs(tabs: WorkspaceTab[]): WorkspaceTab[] {
  const isLive = (file: FilePaneTab) => isAgentTab(file);
  return tabs.flatMap((tab) => {
    if (!tab.editorPanes.some((pane) => pane.files.some(isLive)))
      return [tab];
    let remaining: WorkspaceTab | null = tab;
    const panes: EditorPane[] = [];
    for (const pane of tab.editorPanes) {
      const files = pane.files.filter((file) => !isLive(file));
      if (files.length === pane.files.length) {
        panes.push(pane);
      } else if (files.length === 0) {
        remaining = remaining && closeLeaf(remaining, pane.id);
      } else {
        panes.push({
          ...pane,
          files,
          activeFileId: files.some((file) => file.id === pane.activeFileId)
            ? pane.activeFileId
            : files[0].id,
        });
      }
    }
    return remaining ? [{ ...remaining, editorPanes: panes }] : [];
  });
}

/** Also removes tabs saved by the earlier, persistent Inbox implementation. */
export function withoutInboxSessions(
  snapshot: WorkspaceSnapshot,
): WorkspaceSnapshot {
  const inboxIds = snapshot.sessions
    .filter((session) => session.inboxAsk)
    .map((session) => session.id);
  if (inboxIds.length === 0) return snapshot;
  let tabs = snapshot.tabs;
  for (const id of inboxIds) {
    tabs = tabs.flatMap((tab) => {
      if (!leafIds(tab.layout).includes(id)) return [tab];
      const next = closeLeaf(tab, id);
      return next ? [next] : [];
    });
  }
  return {
    ...snapshot,
    tabs,
    sessions: snapshot.sessions.filter((session) => !session.inboxAsk),
    activeTabId: tabs.some((tab) => tab.id === snapshot.activeTabId)
      ? snapshot.activeTabId
      : (tabs[0]?.id ?? ""),
  };
}

export function parseProjectReturnTargets(raw: unknown): ProjectReturnMemory {
  const memory = new Map<string, string>();
  if (!Array.isArray(raw)) return memory;
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    if (!("projectPath" in entry)) continue;
    const projectPath = (entry as { projectPath?: unknown }).projectPath;
    if (typeof projectPath !== "string" || !projectPath.trim()) continue;

    const remembered =
      (entry as { paneId?: unknown }).paneId ??
      (entry as { tabId?: unknown }).tabId;
    if (typeof remembered !== "string" || !remembered.trim()) continue;

    memory.set(pathKey(projectPath), remembered.trim());
  }
  return memory;
}

export function withProjectReturnTargets(
  snapshot: WorkspaceSnapshot,
  memory: ProjectReturnMemory,
): WorkspaceSnapshot {
  const valid = reconcileProjectReturn({
    ...snapshot,
    memory,
    activeTabId: "",
  });
  return {
    ...snapshot,
    projectReturnTargets: [...valid].map(([projectPath, paneId]) => ({
      projectPath,
      tabId: paneId,
    })),
  };
}
