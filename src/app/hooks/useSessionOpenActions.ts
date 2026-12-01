import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { newDefaultSession, type Session } from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { isPreparingHandoff } from "../../features/sessions/model/handoff";
import { linkedWorkItemFromInboxItem } from "../../features/sessions/data/sessionWorkItem";
import { trackCiRepair } from "../../features/inbox/model/ciRepairTracking";
import { rememberProject, sameProjectPath, type RecentProject } from "../../features/projects/model/recents";
import { OPEN_REMOTE_PROJECT_EVENT } from "../../features/connections/model/connections";
import { trNow } from "../model/localeNow";
import type { CiRepairRequest } from "../../features/inbox/model/ciRepair";
import type { InboxItem } from "../../features/inbox/model/githubTasks";

type Options = {
  sessionsRef: MutableRefObject<Session[]>;
  history: SessionSummary[];
  sessionDefaults?: Session | SessionSummary;
  onLeaveInbox: () => void;
  onSelectHistorySession: (id: string) => Promise<unknown>;
  ensureOpenSession: (id: string) => Promise<Session | null>;
  onSubmit: (id: string, text: string, blocks: never[], options?: Record<string, unknown>) => boolean;
  closeAllViews: () => void;
  closeFilePicker: () => void;
  setSidebarTab: (tab: "sessions", cwd?: string) => void;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  setProjectCwd: Dispatch<SetStateAction<string>>;
  setRecents: Dispatch<SetStateAction<RecentProject[]>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
};

/** Open a session from an inbox card, a CI repair, automation or archive. */
export function useSessionOpenActions({
  sessionsRef,
  history,
  sessionDefaults,
  onLeaveInbox,
  onSelectHistorySession,
  ensureOpenSession,
  onSubmit,
  closeAllViews,
  closeFilePicker,
  setSidebarTab,
  setInboxViewOpen,
  setNotesViewOpen,
  setSearchViewOpen,
  setSettingsOpen,
  setProjectCwd,
  setRecents,
  setSessions,
}: Options) {
  const openGeneration = useRef(0);
  const onOpenInboxSession = useCallback(
    (sessionId: string) => {
      openGeneration.current += 1;
      onLeaveInbox();
      const cwd =
        sessionsRef.current.find((session) => session.id === sessionId)?.cwd ??
        history.find((session) => session.id === sessionId)?.cwd;
      setSidebarTab("sessions", cwd);
      void onSelectHistorySession(sessionId);
    },
    [history, onLeaveInbox, onSelectHistorySession, sessionsRef, setSidebarTab],
  );

  const onRepairChecks = useCallback(
    async (item: InboxItem, request: CiRepairRequest, sessionId?: string) => {
      const cwd = item.projectPath;
      if (!cwd) throw new Error(trNow("app.gate.session.local_first"));
      let session = sessionId ? await ensureOpenSession(sessionId) : undefined;
      if (
        sessionId &&
        (!session ||
          session.inboxAsk ||
          session.orchestrationLeadId ||
          !sameProjectPath(session.cwd, cwd))
      ) {
        throw new Error(trNow("app.gate.session.choose_from_project"));
      }
      if (
        session &&
        (session.busy || session.pendingSwitch || isPreparingHandoff(session))
      ) {
        throw new Error(trNow("app.gate.session.busy_there"));
      }
      if (!session) {
        session = {
          ...newDefaultSession(cwd, sessionDefaults?.runtimeMode),
          title: `${trNow("inapp.title.fix_ci", { number: item.number })}: ${item.title}`,
          linkedWorkItem: linkedWorkItemFromInboxItem(item) ?? undefined,
        };
        const next = [...sessionsRef.current, session];
        sessionsRef.current = next;
        setSessions(next);
      }
      const repairSessionId = session.id;
      trackCiRepair(cwd, request, repairSessionId, (settle) =>
        onSubmit(repairSessionId, request.text, [], {
          ciRepair: request,
          noteCard: undefined,
          handoffCard: undefined,
          onSettled: (outcome: { status: "completed" | "failed" | "cancelled" }) => settle(outcome.status),
        }),
      );
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setSearchViewOpen(false);
      setSidebarTab("sessions", cwd);
      await onSelectHistorySession(session.id);
    },
    [ensureOpenSession, onSubmit, onSelectHistorySession, sessionDefaults, sessionsRef, setInboxViewOpen, setNotesViewOpen, setSearchViewOpen, setSessions, setSidebarTab],
  );

  const onOpenAutomationSession = useCallback(
    async (sessionId: string) => {
      const generation = ++openGeneration.current;
      const session = await ensureOpenSession(sessionId);
      if (openGeneration.current !== generation) return;
      if (!session) throw new Error(trNow("session.unavailable.generic"));
      closeAllViews();
      closeFilePicker();
      setSidebarTab("sessions", session.cwd);
      setProjectCwd(session.cwd);
      setRecents(rememberProject(session.cwd));
      await onSelectHistorySession(sessionId);
    },
    [closeAllViews, closeFilePicker, ensureOpenSession, onSelectHistorySession, setProjectCwd, setRecents, setSidebarTab],
  );


  const onOpenArchivedSession = useCallback(
    (sessionId: string) => {
      openGeneration.current += 1;
      setSettingsOpen(false);
      void onSelectHistorySession(sessionId);
    },
    [onSelectHistorySession, setSettingsOpen],
  );

  return {
    onOpenInboxSession,
    onRepairChecks,
    onOpenAutomationSession,
    onOpenArchivedSession,
  };
}

export function useSessionOpenActionsState() {
  const [remoteProjectDialogOpen, setRemoteProjectDialogOpen] = useState(false);
  useEffect(() => {
    const open = () => setRemoteProjectDialogOpen(true);
    window.addEventListener(OPEN_REMOTE_PROJECT_EVENT, open);
    return () => window.removeEventListener(OPEN_REMOTE_PROJECT_EVENT, open);
  }, []);
  return { remoteProjectDialogOpen, setRemoteProjectDialogOpen };
}
