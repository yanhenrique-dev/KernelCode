import type { WorkspaceWorkersState } from "./useWorkspaceWorkers";

import { useTitleTabs } from "../hooks/useTitleTabs";
import { ciRepairSessions } from "../../features/inbox/model/ciRepairSessions";
import { useMemo } from "react";
import { useStableValue } from "../../shared/hooks/useStableValue";
import { useInboxActivity } from "../../features/inbox/hooks/useInboxUnseen";
import { projectName } from "../../shared/lib/paths";
import { sameProjectPath } from "../../features/projects/model/recents";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { historyWithLiveSessions } from "../../features/sessions/data/sessionHistory";
import { sameSessionSummaries } from "../../features/sessions/data/sessionHistory";
import { summaryFromSession } from "../../features/sessions/data/sessionHistory";

export function useWorkspaceSidebarData(state: WorkspaceWorkersState) {
  const {
    activeAppView,
    appViewScope,
    deckProjectTabs,
    dirtyFiles,
    history,
    insetLayout,
    linkedSessionUpdatesRef,
    monoCovers,
    monoViewTabId,
    notesEnabled,
    onInboxAppeared,
    openAppViews,
    orchestrationRuns,
    projectBranches,
    promptableSessions,
    recents,
    sessions,
    settingsOpen,
    shownMonoTabs,
    sidebarCwd,
    storedLinkedSessions,
    tabProjectsRef,
    titleTabOrder,
    unseenFinishedIds,
  } = state;

  const { titleTabs } = useTitleTabs({
    deckProjectTabs,
    sessions,
    dirtyFiles,
    unseenFinishedIds,
    insetLayout,
    openAppViews,
    notesEnabled,
    shownMonoTabs,
    sidebarCwd,
    titleTabOrder,
    settingsOpen,
    monoCovers,
    monoViewTabId,
    activeAppView,
    tabProjectsRef,
  });

  // `history` now spans every visited project; consumers that expect the
  // current project only get this slice.
  const projectHistory = useMemo(
    () => history.filter((entry) => sameProjectPath(entry.cwd, sidebarCwd)),
    [history, sidebarCwd],
  );

  const sidebarHistoryRows = useMemo(
    () =>
      historyWithLiveSessions(
        history,
        // A habit's hidden run is never one of the project's chats.
        promptableSessions,
        sidebarCwd,
        {
          ...(projectBranches?.current
            ? { branch: projectBranches.current }
            : {}),
          ...(sidebarCwd && sidebarCwd !== "~"
            ? { repo: projectName(sidebarCwd) }
            : {}),
        },
        orchestrationRuns,
      ),
    [
      history,
      projectBranches,
      promptableSessions,
      sidebarCwd,
      orchestrationRuns,
    ],
  );
  const sidebarHistory = useStableValue(
    sidebarHistoryRows,
    sameSessionSummaries,
  );
  const {
    unseen: inboxUnseen,
    linkedSessionUpdateIds,
    linkedSessionUpdates,
  } = useInboxActivity(recents, sidebarCwd, sidebarHistory, {
    onAppeared: onInboxAppeared,
    scopeProject: appViewScope,
  });
  linkedSessionUpdatesRef.current = linkedSessionUpdates;
  const inboxRelatedSessions = useMemo(() => {
    const byId = new Map<string, SessionSummary>();
    for (const session of storedLinkedSessions) byId.set(session.id, session);
    for (const session of history) {
      if (session.linkedWorkItem) byId.set(session.id, session);
    }
    for (const session of sessions) {
      if (session.inboxAsk || !session.linkedWorkItem) continue;
      const current = byId.get(session.id);
      const summary = summaryFromSession(session);
      byId.set(
        session.id,
        current
          ? {
              ...current,
              harness: summary.harness,
              model: summary.model,
              runtimeMode: summary.runtimeMode,
              title: summary.title,
              cwd: summary.cwd,
              linkedWorkItem: summary.linkedWorkItem,
            }
          : summary,
      );
    }
    return [...byId.values()].sort(
      (a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id),
    );
  }, [history, sessions, storedLinkedSessions]);
  const repairSessions = useMemo(
    () => ciRepairSessions(history, sessions),
    [history, sessions],
  );
  const openProjectSessionRows = useMemo(
    () =>
      sessions
        .filter(
          (session) =>
            !session.inboxAsk &&
            !session.ephemeral &&
            !session.orchestrationLeadId &&
            sameProjectPath(session.cwd, sidebarCwd),
        )
        .map((session) =>
          summaryFromSession(session, {
            ...(projectBranches?.current
              ? { branch: projectBranches.current }
              : {}),
            ...(sidebarCwd && sidebarCwd !== "~"
              ? { repo: projectName(sidebarCwd) }
              : {}),
          }),
        ),
    [projectBranches, sessions, sidebarCwd],
  );
  const openProjectSessions = useStableValue(
    openProjectSessionRows,
    sameSessionSummaries,
  );

  return {
    ...state,
    titleTabs,
    projectHistory,
    sidebarHistory,
    inboxUnseen,
    linkedSessionUpdateIds,
    inboxRelatedSessions,
    repairSessions,
    openProjectSessions,
  };
}


export type WorkspaceSidebarDataState = ReturnType<typeof useWorkspaceSidebarData>;
