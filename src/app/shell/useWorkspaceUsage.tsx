import type { WorkspaceContextState } from "./useWorkspaceContext";

import { useOverlayNotices } from "../overlays/useOverlayNotices";
import { useWindowCloseGuard } from "../overlays/useWindowCloseGuard";
import { getCurrentWindow } from "../../platform/tauri/window";
import { useEffect } from "react";
import { useLayoutEffect } from "react";
import { useMemo } from "react";
import { useRef } from "react";
import { useStableValue } from "../../shared/hooks/useStableValue";
import { setsEqual } from "../../shared/lib/sets";
import { collectRunningTerminals } from "../model/runningTerminals";
import { isRunningTerminalOpen } from "../model/runningTerminals";
import { latestTurnNeedsHarnessLogin } from "../../integrations/harness";
import { PLAN_ADJUST_EVENT } from "../../features/sessions/model/plan";
import { sessionNeedsInput } from "../../features/sessions/model/session";
import { upsertSession } from "../../features/sessions/data/sessionStore";
import { liveAgentsFromSessions } from "../../features/sessions/model/liveAgents";
import { useUnseenFinishedSessions } from "../../features/sessions/hooks/useUnseenFinishedSessions";
import { useUnseenReplyCounts } from "../../features/sessions/hooks/useUnseenReplyCounts";
import { loadNotificationsEnabled } from "../../features/notifications/data/notifications";
import { probeNotificationPermission } from "../../features/notifications/data/notifications";
import { setWindowFocused } from "../../features/notifications/data/notifications";
import { useInputNotifications } from "../../features/notifications/hooks/useInputNotifications";
import { listMonos } from "../../features/monos/model/mono";
import { isHabitRun } from "../../features/monos/model/monoHabits";
import { MARK_DELIVERABLE_EVENT } from "../../features/sessions/model/deliverables";
import { REMOVE_DELIVERABLE_EVENT } from "../../features/sessions/model/deliverables";
import { addDeliverable } from "../../features/sessions/model/deliverables";
import { removeDeliverable } from "../../features/sessions/model/deliverables";
import { logError } from "../../shared/lib/log";

export function useWorkspaceUsage(state: WorkspaceContextState) {
  const {
    active,
    activeTab,
    activeTabId,
    activeTabIdRef,
    automationsViewOpen,
    automationsViewOpenRef,
    busySessionIds,
    composerFocused,
    currentProjectDock,
    dirtyFilesRef,
    flushForegroundHarnessEvents,
    flushHarnessEvents,
    inboxAskPortal,
    inboxViewOpen,
    inboxViewOpenRef,
    insetLayout,
    keepWorkspaceTab,
    lastDockSideRef,
    liveAgentsEnabled,
    monoCovers,
    monoShownSessionFocused,
    monoViewId,
    monoViewSession,
    monosSnap,
    notesViewOpen,
    notesViewOpenRef,
    projectCwd,
    projectCwdRef,
    projectTerminalFocusedRef,
    projectTerminals,
    projectTerminalsRef,
    readProjectReturnMemory,
    searchViewOpen,
    searchViewOpenRef,
    sessions,
    sessionsRef,
    setComposerFocusToken,
    setComposerFocused,
    setSessions,
    setUpdateNotice,
    setWhatsNewVersion,
    settingsOpen,
    settingsOpenRef,
    shownMonoSessionId,
    t,
    tabs,
    tabsRef,
  } = state;

  const usageSource = insetLayout && monoViewSession ? monoViewSession : active;
  const usageProviders = useMemo(() => {
    if (!usageSource) return [];
    if (usageSource.harness === "opencode") return ["opencode" as const];
    return [];
  }, [usageSource?.harness]);
  const usageSession = useMemo(() => {
    if (!usageSource) return undefined;
    return {
      id: usageSource.id,
      harness: usageSource.harness,
      model: usageSource.model,
      authRequired: latestTurnNeedsHarnessLogin(usageSource.blocks),
    };
  }, [
    usageSource?.id,
    usageSource?.harness,
    usageSource?.model,
    usageSource?.blocks,
    usageSource?.providerAccountId,
  ]);
  const runningTerminals = useMemo(
    () => collectRunningTerminals({ projectTerminals, projectCwd, tabs }),
    [projectCwd, projectTerminals, tabs],
  );
  const runningTerminalOpen = useMemo(
    () =>
      isRunningTerminalOpen({
        runningTerminals,
        currentProjectDock,
        activeTab,
      }),
    [activeTab, currentProjectDock, runningTerminals],
  );

  const nextApprovalSessionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const session of sessions) {
      if (sessionNeedsInput(session)) {
        ids.add(session.id);
        if (session.orchestrationLeadId) ids.add(session.orchestrationLeadId);
      }
    }
    return ids;
  }, [sessions]);
  const approvalSessionIdsRef = useRef(nextApprovalSessionIds);
  if (!setsEqual(approvalSessionIdsRef.current, nextApprovalSessionIds)) {
    approvalSessionIdsRef.current = nextApprovalSessionIds;
  }
  const approvalSessionIds = approvalSessionIdsRef.current;

  const activeSessionId = inboxViewOpen
    ? inboxAskPortal?.sessionId
    : shownMonoSessionId && monoShownSessionFocused
      ? shownMonoSessionId
      : (monoViewSession?.id ?? active?.id);
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;

  // Sessions that belong in the UI: a habit's hidden run is not one of them,
  // and asks through its Mono's chat rather than on its own.
  const promptableSessions = useMemo(
    () => sessions.filter((session) => !session.ephemeral),
    [sessions],
  );
  useInputNotifications(promptableSessions, activeSessionId);

  // A deliverable is pinned from the explorer menu and shown under the turn
  // that produced it; the card's remove action takes it back out.
  useEffect(() => {
    const apply = (event: Event, remove: boolean) => {
      const detail = (event as CustomEvent<{ path?: string }>).detail;
      const path = detail?.path;
      const sessionId = activeSessionIdRef.current;
      if (!path || !sessionId) return;
      const latest = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!latest) return;
      const updated = remove
        ? removeDeliverable(latest, path)
        : addDeliverable(latest, path);
      if (updated === latest) return;
      sessionsRef.current = sessionsRef.current.map((session) =>
        session.id === sessionId ? updated : session,
      );
      setSessions(sessionsRef.current);
      if (!isHabitRun(sessionId)) void upsertSession(updated);
    };
    const onMark = (event: Event) => apply(event, false);
    const onRemove = (event: Event) => apply(event, true);
    window.addEventListener(MARK_DELIVERABLE_EVENT, onMark);
    window.addEventListener(REMOVE_DELIVERABLE_EVENT, onRemove);
    return () => {
      window.removeEventListener(MARK_DELIVERABLE_EVENT, onMark);
      window.removeEventListener(REMOVE_DELIVERABLE_EVENT, onRemove);
    };
  }, []);

  // A plan card asked for a revision. The block id names the session; the
  // token makes that session's composer arm Plan mode and take focus.
  useEffect(() => {
    const onAdjust = (event: Event) => {
      const blockId = (event as CustomEvent<{ blockId?: string }>).detail
        ?.blockId;
      if (!blockId) return;
      setSessions((prev) => {
        let changed = false;
        const next = prev.map((session) => {
          if (session.busy) return session;
          const block = session.blocks.find((entry) => entry.id === blockId);
          if (!block || block.role !== "plan") return session;
          changed = true;
          return {
            ...session,
            planAdjustToken: (session.planAdjustToken ?? 0) + 1,
          };
        });
        return changed ? next : prev;
      });
    };
    window.addEventListener(PLAN_ADJUST_EVENT, onAdjust);
    return () => window.removeEventListener(PLAN_ADJUST_EVENT, onAdjust);
  }, []);

  // Cache the OS decision so a turn ending later can skip a denied banner.
  useEffect(() => {
    if (loadNotificationsEnabled()) void probeNotificationPermission();
  }, []);
  const unseenFinishedIds = useUnseenFinishedSessions(
    sessions,
    busySessionIds,
    activeSessionId,
  );
  const monoSessionIds = useMemo(
    () =>
      new Set(
        listMonos().flatMap((mono) => (mono.sessionId ? [mono.sessionId] : [])),
      ),
    // The roster is read through its snapshot.
    [monosSnap],
  );
  // How many replies each Mono has that the user has not read, for the rail.
  const monoReplies = useUnseenReplyCounts(
    monoSessionIds,
    busySessionIds,
    activeSessionId,
  );

  const liveAgentRows = useMemo(
    () =>
      liveAgentsEnabled
        ? liveAgentsFromSessions(
            promptableSessions,
            unseenFinishedIds,
            new Set(
              listMonos().flatMap((mono) =>
                mono.sessionId ? [mono.sessionId] : [],
              ),
            ),
            t,
          )
        : [],
    [liveAgentsEnabled, promptableSessions, unseenFinishedIds, monosSnap, t],
  );
  // Rebuilt for every streamed batch; identity only moves when a row does.
  const liveAgents = useStableValue(liveAgentRows);

  const {
    hiddenApprovalToasts,
    reminderNoticesHeight,
    setReminderNoticesHeight,
    harnessUpdateHeight,
    setHarnessUpdateHeight,
    pressureChipHost,
    setPressureChipHost,
    onOpenWhatsNew,
    onDismissUpdate,
  } = useOverlayNotices({
    promptableSessions,
    activeTabId,
    tabs,
    composerFocused,
    monoViewId,
    monoCovers,
    setUpdateNotice,
    setWhatsNewVersion,
    t,
  });

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        setWindowFocused(focused);
        if (focused) {
          flushForegroundHarnessEvents();
          if (
            document.activeElement === document.body &&
            !projectTerminalFocusedRef.current &&
            !searchViewOpenRef.current &&
            !inboxViewOpenRef.current &&
            !notesViewOpenRef.current &&
            !automationsViewOpenRef.current &&
            !settingsOpenRef.current
          ) {
            setComposerFocused(true);
            setComposerFocusToken((token) => token + 1);
          }
        }
      })
      .then((fn) => {
        // listen() resolves asynchronously; a StrictMode cleanup can run before
        // that. Remove immediately if this effect is already gone.
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(logError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [flushForegroundHarnessEvents]);

  useEffect(() => {
    const onVisible = () => {
      // Flush on hiding too: WebKit can suspend a pending animation frame,
      // leaving the last output stranded until another event or activation.
      flushHarnessEvents();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [flushHarnessEvents]);

  useLayoutEffect(() => {
    // Catch up only the newly visible panes before paint. Other streams keep
    // their background timer instead of adding work to this tab switch.
    flushForegroundHarnessEvents();
  }, [
    activeTabId,
    monoViewId,
    inboxViewOpen,
    inboxAskPortal?.sessionId,
    shownMonoSessionId,
    searchViewOpen,
    notesViewOpen,
    automationsViewOpen,
    settingsOpen,
    flushForegroundHarnessEvents,
  ]);

  useWindowCloseGuard({
    dirtyFilesRef,
    sessionsRef,
    tabsRef,
    activeTabIdRef,
    projectCwdRef,
    projectTerminalsRef,
    lastDockSideRef,
    readProjectReturnMemory,
    flushHarnessEvents,
    keepWorkspaceTab,
  });

  return {
    ...state,
    usageProviders,
    usageSession,
    runningTerminals,
    runningTerminalOpen,
    approvalSessionIds,
    activeSessionId,
    activeSessionIdRef,
    promptableSessions,
    unseenFinishedIds,
    monoReplies,
    liveAgents,
    hiddenApprovalToasts,
    reminderNoticesHeight,
    setReminderNoticesHeight,
    harnessUpdateHeight,
    setHarnessUpdateHeight,
    pressureChipHost,
    setPressureChipHost,
    onOpenWhatsNew,
    onDismissUpdate,
  };
}


export type WorkspaceUsageState = ReturnType<typeof useWorkspaceUsage>;
