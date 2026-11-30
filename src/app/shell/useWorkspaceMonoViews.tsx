import type { WorkspacePanePropsState } from "./useWorkspacePaneProps";

import { useEffect } from "react";
import { useMemo } from "react";
import { useState } from "react";
import { WindowControls } from "../../platform/tauri/WindowControls";
import { MonoOverview } from "../../features/monos/ui/MonoOverview";
import { MonoActivityView } from "../../features/monos/ui/MonoActivityView";
import { launchedSessionState } from "../../features/monos/model/monoSpawnedSessions";
import { monoSpawnedSessions } from "../../features/monos/model/monoSpawnedSessions";
import type { LaunchedSessionState } from "../../features/monos/model/monoSpawnedSessions";
import type { LaunchedSessionView } from "../../features/monos/model/monoSpawnedSessions";
import { resolveMonoActivity } from "../../features/monos/model/monoActivity";
import { sessionEditPaths } from "../../features/sessions/model/checkpointEdits";
import { useSessionChangeTotals } from "../../features/sessions/ui/SessionReview";
import { sessionDisplayTitle } from "../../features/sessions/model/session";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import { getSession } from "../../features/sessions/data/sessionStore";
import { monoForSession } from "../../features/monos/model/mono";
import { monoLook } from "../../features/monos/model/mono";
import { monoState } from "../../features/monos/model/mono";
import { artifactCards } from "../../features/artifacts/data/artifacts";
import { SessionPane } from "../../features/sessions/ui/SessionPane";

export function useWorkspaceMonoViews(state: WorkspacePanePropsState) {
  const {
    composerFocusToken,
    composerFocused,
    history,
    monoActivity,
    monoChangesRequest,
    monoCovers,
    monoOverviewDocument,
    monoOverviewOpen,
    monoOverviewTab,
    monoShownSessionFocused,
    monoViewId,
    monoViewSession,
    onApproval,
    onOpenDiff,
    onOpenFile,
    onOpenMonoDiff,
    onOpenMonoLaunchedSession,
    projectTerminalFocused,
    sessionPaneProps,
    sessions,
    setMonoOverviewDocument,
    setMonoOverviewOpen,
    setMonoOverviewTab,
    setMonoSettingsFor,
    setMonoShownSession,
    setMonoShownSessionFocused,
    showMonoLaunchedSession,
    shownMonoSessionId,
    t,
  } = state;

  const monoViewMono = monoViewId ? monoForSession(monoViewId) : undefined;
  const onOpenMonoViewSettings = monoViewMono
    ? () => setMonoSettingsFor(monoViewMono.id)
    : undefined;
  const selectedMonoActivity = resolveMonoActivity(
    monoActivity,
    monoViewSession,
  );
  // The chat marks the turn whose activity the overview is showing.
  const monoActivityShownTurnId =
    monoOverviewOpen && monoOverviewTab === "activity"
      ? selectedMonoActivity?.turnId
      : undefined;
  const monoViewBlocks = monoViewSession?.blocks;
  const monoViewBusy = !!monoViewSession?.busy;
  const monoViewCwd = monoViewSession ? sessionWorkCwd(monoViewSession) : "";
  const monoEditedPaths = useMemo(
    () =>
      monoViewBlocks && !monoViewBusy
        ? sessionEditPaths(monoViewBlocks)
        : undefined,
    [monoViewBlocks, monoViewBusy],
  );
  // The session's changes, on the overview's tab instead of under a message.
  const monoChangeTotals = useSessionChangeTotals(
    monoViewSession?.id ?? "",
    monoViewCwd,
    {
      enabled: !monoViewSession?.worktreeRemoved,
      busy: monoViewBusy,
      editedPaths: monoEditedPaths,
    },
  );
  const monoLaunches = useMemo(
    () => (monoViewBlocks ? monoSpawnedSessions(monoViewBlocks) : []),
    [monoViewBlocks],
  );
  const monoDocuments = useMemo(
    () => (monoViewBlocks ? artifactCards(monoViewBlocks) : []),
    [monoViewBlocks],
  );
  const monoActivityView =
    monoViewSession && selectedMonoActivity ? (
      <MonoActivityView
        key={selectedMonoActivity.turnId}
        blocks={selectedMonoActivity.blocks}
        live={selectedMonoActivity.live}
        cwd={sessionWorkCwd(monoViewSession)}
        onApproval={
          monoViewSession.worktreeRemoved
            ? undefined
            : (requestId, decision) =>
                onApproval(monoViewSession.id, requestId, decision)
        }
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    ) : null;
  // Status for the cards of the sessions the open Mono launched, rebuilt only
  // when one changes state or title rather than on every streamed token. One
  // that is no longer open cannot be running, so it reads as done.
  // A card names its session as the sidebar does. One that is not open has
  // its saved title fetched, rather than the prompt it was launched with, so
  // opening it does not rename the card.
  const [storedLaunchTitles, setStoredLaunchTitles] = useState<
    ReadonlyMap<string, string>
  >(() => new Map());
  // The two derived keys below walk every launch; indexing the open sessions
  // once turns M full scans of N sessions into one N-pass build plus M lookups.
  const sessionsById = useMemo(
    () =>
      monoLaunches.length
        ? new Map(sessions.map((session) => [session.id, session]))
        : undefined,
    [sessions, monoLaunches.length],
  );
  const unopenedLaunchesKey = JSON.stringify(
    monoLaunches.flatMap((launch) =>
      storedLaunchTitles.has(launch.sessionId) ||
      sessionsById?.has(launch.sessionId)
        ? []
        : [launch.sessionId],
    ),
  );
  useEffect(() => {
    const ids: string[] = JSON.parse(unopenedLaunchesKey);
    if (ids.length === 0) return;
    let current = true;
    void Promise.all(ids.map((id) => getSession(id).catch(() => null))).then(
      (stored) => {
        if (!current) return;
        setStoredLaunchTitles((previous) => {
          const next = new Map(previous);
          stored.forEach((session, index) =>
            next.set(ids[index], session?.title ?? ""),
          );
          return next;
        });
      },
    );
    return () => {
      current = false;
    };
  }, [unopenedLaunchesKey]);
  const monoLaunchesKey = JSON.stringify(
    monoLaunches.map((launch) => {
      const live = sessionsById?.get(launch.sessionId);
      return live
        ? [launch.sessionId, launchedSessionState(live), live.title]
        : [
            launch.sessionId,
            "done",
            storedLaunchTitles.get(launch.sessionId) || launch.title,
          ];
    }),
  );
  const monoLaunchedSessions = useMemo(
    () =>
      new Map<string, LaunchedSessionView>(
        (
          JSON.parse(monoLaunchesKey) as [
            string,
            LaunchedSessionState,
            string,
          ][]
        ).map(([id, state, title]) => [id, { state, title }]),
      ),
    [monoLaunchesKey],
  );
  const monoShownSessionPane = shownMonoSessionId
    ? sessions.find((session) => session.id === shownMonoSessionId)
    : undefined;
  const monoShownSessionActive =
    !!monoShownSessionPane && monoShownSessionFocused;
  const monoShownSessionView = monoShownSessionPane
    ? {
        sessionId: monoShownSessionPane.id,
        title: sessionDisplayTitle(
          monoShownSessionPane.title,
          monoShownSessionPane.harness,
          t,
        ),
        pane: (
          <SessionPane
            {...sessionPaneProps}
            session={monoShownSessionPane}
            // The Mono view covers the workspace, so a review opens
            // beside the chat rather than in a hidden tab.
            onOpenDiff={onOpenMonoDiff}
            // The Mono runs this session; handing it off or asking for a
            // second opinion belongs in its own tab.
            onSecondOpinion={undefined}
            onHandoff={undefined}
            visible={monoCovers}
            focused={monoShownSessionActive && !projectTerminalFocused}
            inSplit={false}
            addToChatTarget={false}
            composerFocused={
              monoShownSessionActive &&
              composerFocused &&
              !projectTerminalFocused
            }
            composerFocusToken={composerFocusToken}
          />
        ),
      }
    : undefined;
  const monoOverviewPanel =
    monoViewMono && monoViewSession ? (
      <MonoOverview
        key={monoViewMono.id}
        open={monoOverviewOpen}
        monoId={monoViewMono.id}
        cwd={monoViewSession.cwd}
        agent={monoLook(monoViewMono)}
        state={monoState(monoViewSession, t)}
        launches={monoLaunches}
        sessions={sessions}
        history={history}
        documents={monoDocuments}
        activity={monoActivityView}
        changes={{
          sessionId: monoViewSession.id,
          cwd: monoViewCwd,
          totals: monoChangeTotals,
          request: monoChangesRequest,
          textHarness: monoViewSession.harness,
          projects: monoViewMono.projects,
        }}
        tab={monoOverviewTab}
        onTabChange={setMonoOverviewTab}
        onOpenSession={(sessionId) =>
          showMonoLaunchedSession(monoViewSession.id, sessionId)
        }
        shownSession={monoShownSessionView}
        // Back lands on every session it started.
        onBackFromSession={() => {
          setMonoShownSession(null);
          setMonoShownSessionFocused(false);
        }}
        onOpenSessionInWorkspace={onOpenMonoLaunchedSession}
        onOpenDocument={(id) => {
          setMonoShownSession(null);
          setMonoOverviewDocument(id);
        }}
        shownDocumentId={monoOverviewDocument ?? undefined}
        onBackFromDocument={() => setMonoOverviewDocument(null)}
        onOpenFile={onOpenFile}
        onClose={() => setMonoOverviewOpen(false)}
        windowControls={monoCovers ? <WindowControls /> : undefined}
      />
    ) : null;

  return {
    ...state,
    monoViewMono,
    onOpenMonoViewSettings,
    monoActivityShownTurnId,
    monoLaunchedSessions,
    monoShownSessionActive,
    monoOverviewPanel,
  };
}


export type WorkspaceMonoViewsState = ReturnType<typeof useWorkspaceMonoViews>;
