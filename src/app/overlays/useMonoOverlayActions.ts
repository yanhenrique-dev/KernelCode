import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { MonoActivitySelection } from "../../features/monos/model/monoActivity";
import {
  createMono,
  findMono,
  isMonoSession,
  listMonos,
  saveOpenMono,
} from "../../features/monos/model/mono";
import {
  ensureMonoSession,
  resetMonoSession,
} from "../../features/monos/model/monoWorkspace";
import { deleteSession } from "../../features/sessions/data/sessionStore";
import { flushSessionCheckpoint } from "../../features/sessions/model/checkpoint";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import {
  newDefaultSession,
  type Session,
} from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { orchestrator } from "../../features/orchestration/model/orchestration";
import { forgetHarnessSession } from "../../integrations/harness";
import { stopStreaming } from "../../integrations/harness/core/apply";
import { homeDir } from "../../platform/tauri/fs";
import type { Translate } from "../../shared/lib/locale";

type Options = {
  t: Translate;
  sessionsRef: RefObject<Session[]>;
  removingSessionIds: RefObject<Set<string>>;
  pendingPersist: RefObject<Map<string, Session>>;
  lastPersisted: RefObject<Map<string, string>>;
  lastPersistedUserBlock: RefObject<Map<string, string>>;
  lastBoundProvider: RefObject<Map<string, string>>;
  monoViewIdRef: RefObject<string | null>;
  monoViewRequest: RefObject<number>;
  lastMonoIdRef: RefObject<string | undefined>;
  insetLayoutRef: RefObject<boolean>;
  workspaceNavigation: { cancel: () => void };
  ensureOpenSession: (sessionId: string) => Promise<Session | null>;
  invalidateLoadedSession: (sessionId: string) => void;
  stopSessionForRemoval: (sessionId: string) => Promise<Session | undefined>;
  closeMonoView: () => void;
  monosEnabled: boolean;
  monoOverviewOpen: boolean;
  setMonoViewId: Dispatch<SetStateAction<string | null>>;
  setMonoActivity: Dispatch<SetStateAction<MonoActivitySelection | null>>;
  setMonoOverviewOpen: Dispatch<SetStateAction<boolean>>;
  setMonoSettingsFor: Dispatch<SetStateAction<string | null>>;
  setMonoShownSession: Dispatch<SetStateAction<string | null>>;
  setMonoShownSessionFocused: Dispatch<SetStateAction<boolean>>;
  setMonoOverviewDocument: Dispatch<SetStateAction<string | null>>;
  setOpenMonoTabs: Dispatch<SetStateAction<string[]>>;
  setProjectTerminalFocused: Dispatch<SetStateAction<boolean>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  setComposerFocusToken: Dispatch<SetStateAction<number>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setHistory: Dispatch<SetStateAction<SessionSummary[]>>;
  setStoredLinkedSessions: Dispatch<SetStateAction<SessionSummary[]>>;
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
};

/**
 * Mono rail and settings actions: opening a Mono, its overview/settings
 * toggles and the reset that replaces its conversation.
 */
export function useMonoOverlayActions({
  t,
  sessionsRef,
  removingSessionIds,
  pendingPersist,
  lastPersisted,
  lastPersistedUserBlock,
  lastBoundProvider,
  monoViewIdRef,
  monoViewRequest,
  lastMonoIdRef,
  insetLayoutRef,
  workspaceNavigation,
  ensureOpenSession,
  invalidateLoadedSession,
  stopSessionForRemoval,
  closeMonoView,
  monosEnabled,
  monoOverviewOpen,
  setMonoViewId,
  setMonoActivity,
  setMonoOverviewOpen,
  setMonoSettingsFor,
  setMonoShownSession,
  setMonoShownSessionFocused,
  setMonoOverviewDocument,
  setOpenMonoTabs,
  setProjectTerminalFocused,
  setComposerFocused,
  setComposerFocusToken,
  setSessions,
  setHistory,
  setStoredLinkedSessions,
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
}: Options) {
  const cancelWorkspace = workspaceNavigation.cancel;
  const onOpenMono = useCallback(
    async (monoId: string) => {
      setMonoActivity(null);
      cancelWorkspace();
      const request = ++monoViewRequest.current;
      lastMonoIdRef.current = monoId;
      const session = await ensureMonoSession(monoId, {
        home: homeDir,
        load: ensureOpenSession,
        create: (path) => newDefaultSession(path),
        add: (created) => {
          sessionsRef.current = [...sessionsRef.current, created];
          setSessions(sessionsRef.current);
        },
      });
      if (!session || request !== monoViewRequest.current) return;
      // What the last Mono had open over its overview is its own; another
      // Mono opens on its list.
      if (monoViewIdRef.current !== session.id) {
        setMonoShownSession(null);
        setMonoShownSessionFocused(false);
        setMonoOverviewDocument(null);
      }
      monoViewIdRef.current = session.id;
      saveOpenMono(monoId);
      // App views close with the Mono's arrival, not before the await, so
      // the workspace tab never shows between them.
      setSearchViewOpen(false);
      setInboxViewOpen(false);
      setNotesViewOpen(false);
      setAutomationsViewOpen(false);
      setMonoViewId(session.id);
      if (insetLayoutRef.current) {
        setOpenMonoTabs((current) =>
          current.includes(monoId) ? current : [...current, monoId],
        );
      }
      setProjectTerminalFocused(false);
      setComposerFocused(true);
      setComposerFocusToken((token) => token + 1);
    },
    [
      ensureOpenSession,
      insetLayoutRef,
      lastMonoIdRef,
      monoViewIdRef,
      monoViewRequest,
      sessionsRef,
      setAutomationsViewOpen,
      setComposerFocusToken,
      setComposerFocused,
      setInboxViewOpen,
      setMonoActivity,
      setMonoOverviewDocument,
      setMonoShownSession,
      setMonoShownSessionFocused,
      setMonoViewId,
      setNotesViewOpen,
      setOpenMonoTabs,
      setProjectTerminalFocused,
      setSearchViewOpen,
      setSessions,
      cancelWorkspace,
    ],
  );

  const onToggleMono = useCallback(() => {
    if (monoViewIdRef.current) {
      closeMonoView();
      setComposerFocused(true);
      return;
    }
    if (!monosEnabled) return;
    const last = lastMonoIdRef.current;
    const monoId =
      (last && findMono(last) ? last : undefined) ?? listMonos()[0]?.id;
    if (monoId) void onOpenMono(monoId);
  }, [
    closeMonoView,
    lastMonoIdRef,
    monoViewIdRef,
    monosEnabled,
    onOpenMono,
    setComposerFocused,
  ]);

  /** A new Mono opens straight away, ready to be told what it works on. */
  const onCreateMono = useCallback(
    (projects?: readonly string[]) => {
      const monoId = createMono(projects).id;
      setMonoSettingsFor(monoId);
      void onOpenMono(monoId);
    },
    [onOpenMono, setMonoSettingsFor],
  );

  const onResetMono = useCallback(
    async (sessionId: string): Promise<void> => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current || !isMonoSession(sessionId))
        throw new Error(t("session.unavailable.mono"));
      if (removingSessionIds.current.has(sessionId))
        throw new Error(t("session.reset.busy"));

      removingSessionIds.current.add(sessionId);
      pendingPersist.current.delete(sessionId);
      invalidateLoadedSession(sessionId);
      try {
        await resetMonoSession(current, {
          stop: async (id) => {
            const latest = (await stopSessionForRemoval(id)) ?? current;
            const stopped = {
              ...stopStreaming(latest),
              queueStatus: "paused" as const,
            };
            sessionsRef.current = sessionsRef.current.map((session) =>
              session.id === id ? stopped : session,
            );
            setSessions(sessionsRef.current);
            return stopped;
          },
          remove: async (stopped) => {
            await Promise.all(
              sessionChildHarnesses(stopped).map((harness) =>
                forgetHarnessSession(harness, sessionId),
              ),
            );
            await flushSessionCheckpoint(sessionId);
            const imagePaths = stopped.blocks.flatMap((block) =>
              block.role === "image" && block.image ? [block.image.path] : [],
            );
            await orchestrator.deleteSession(sessionId, () =>
              deleteSession(sessionId, imagePaths),
            );
          },
          replace: (fresh) => {
            pendingPersist.current.delete(sessionId);
            lastPersisted.current.delete(sessionId);
            lastPersistedUserBlock.current.delete(sessionId);
            lastBoundProvider.current.delete(sessionId);
            invalidateLoadedSession(sessionId);
            sessionsRef.current = sessionsRef.current.map((session) =>
              session.id === sessionId ? fresh : session,
            );
            setSessions(sessionsRef.current);
            setHistory((history) =>
              history.filter((entry) => entry.id !== sessionId),
            );
            setStoredLinkedSessions((history) =>
              history.filter((entry) => entry.id !== sessionId),
            );
            if (monoViewIdRef.current === sessionId) {
              monoViewRequest.current += 1;
              monoViewIdRef.current = fresh.id;
              setMonoViewId(fresh.id);
              setComposerFocused(true);
              setComposerFocusToken((token) => token + 1);
            }
          },
        });
      } finally {
        removingSessionIds.current.delete(sessionId);
      }
    },
    [
      invalidateLoadedSession,
      lastBoundProvider,
      lastPersisted,
      lastPersistedUserBlock,
      monoViewIdRef,
      monoViewRequest,
      pendingPersist,
      removingSessionIds,
      sessionsRef,
      setComposerFocusToken,
      setComposerFocused,
      setHistory,
      setMonoViewId,
      setSessions,
      setStoredLinkedSessions,
      stopSessionForRemoval,
      t,
    ],
  );

  const onToggleMonoOverview = useCallback(() => {
    setMonoOverviewOpen(!monoOverviewOpen);
  }, [monoOverviewOpen, setMonoOverviewOpen]);

  return {
    onOpenMono,
    onToggleMono,
    onCreateMono,
    onResetMono,
    onToggleMonoOverview,
  };
}
