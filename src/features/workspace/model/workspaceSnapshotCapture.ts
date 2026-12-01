import type { ProjectReturnMemory } from "../../projects/model/projectReturn";
import {
  isDockSide,
  type DockSide,
  type ProjectTerminalDock,
} from "../../projects/model/projectTerminal";
import type { Session } from "../../sessions/model/session";
import { leafIds, type WorkspaceTab } from "./layout";
import {
  withProjectReturnTargets,
  withoutInboxSessions,
  withoutLiveTabs,
} from "./workspaceSnapshotNormalize";
import { sessionStub } from "./workspaceSnapshotSessions";
import {
  sanitizeProjectTerminal,
  sanitizeTab,
} from "./workspaceSnapshotTabs";
import type {
  WorkspaceSessionStub,
  WorkspaceSnapshot,
} from "./workspaceSnapshotTypes";

export function collectWorkspaceSnapshot(
  tabs: WorkspaceTab[],
  sessions: Session[],
  activeTabId: string,
  projectCwd: string,
  memory: ProjectReturnMemory,
  projectTerminals: ProjectTerminalDock[] = [],
  lastDockSide?: DockSide,
  keepTab?: (tab: WorkspaceTab) => boolean,
): WorkspaceSnapshot {
  // Tabs left out (another worktree's, say) do not reopen, and neither do
  // sessions that only they showed.
  const kept = keepTab ? tabs.filter(keepTab) : tabs;
  const keptIds = new Set(kept.flatMap((tab) => leafIds(tab.layout)));
  const droppedIds = new Set(
    tabs
      .filter((tab) => !kept.includes(tab))
      .flatMap((tab) => leafIds(tab.layout))
      .filter((id) => !keptIds.has(id)),
  );
  const prepared = withoutInboxSessions({
    tabs: withoutLiveTabs(kept)
      .map(sanitizeTab)
      .filter((tab): tab is WorkspaceTab => tab != null),
    sessions: sessions
      .filter((session) => !droppedIds.has(session.id))
      .map(sessionStub)
      .filter((stub): stub is WorkspaceSessionStub => stub != null),
    activeTabId,
    projectCwd: projectCwd.trim() || "~",
    projectTerminals: projectTerminals
      .map(sanitizeProjectTerminal)
      .filter((dock): dock is ProjectTerminalDock => dock != null),
    ...(isDockSide(lastDockSide) ? { lastDockSide } : {}),
  });
  // withoutInboxSessions repairs the focus when it drops tabs, but tabs can
  // also be dropped by keepTab, the live-tab filter or sanitizeTab before it
  // runs (and it returns early when there is no Inbox session). Never persist
  // an active id that is not in the snapshot's own tab list.
  const snapshot: WorkspaceSnapshot = {
    ...prepared,
    activeTabId: prepared.tabs.some((tab) => tab.id === prepared.activeTabId)
      ? prepared.activeTabId
      : (prepared.tabs[0]?.id ?? ""),
  };
  return withProjectReturnTargets(snapshot, memory);
}
