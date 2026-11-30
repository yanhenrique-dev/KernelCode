import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { Block, Session } from "../../features/sessions/model/session";
import type { MonoOverviewTab } from "../../features/monos/ui/MonoOverview";
import type { Translate } from "../../shared/lib/locale";

type Options = {
  t: Translate;
  ensureOpenSession: (sessionId: string) => Promise<Session | null>;
  onSelectHistorySession: (sessionId: string) => Promise<unknown>;
  shownMonoSessionIdRef: RefObject<string | undefined>;
  monoViewIdRef: RefObject<string | null>;
  closeMonoView: () => void;
  setSidebarTab: (tab: "sessions", cwd?: string) => void;
  setMonoOverviewTab: Dispatch<SetStateAction<MonoOverviewTab>>;
  setMonoOverviewDocument: Dispatch<SetStateAction<string | null>>;
  setMonoOverviewOpen: Dispatch<SetStateAction<boolean>>;
  setMonoShownSession: Dispatch<SetStateAction<string | null>>;
  setMonoShownSessionFocused: Dispatch<SetStateAction<boolean>>;
  setProjectTerminalFocused: Dispatch<SetStateAction<boolean>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
};

/**
 * Mono overview navigation: opening a launched session in the workspace or
 * over the overview, with Back returning to the launch list.
 */
export function useMonoLaunchedActions({
  t,
  ensureOpenSession,
  onSelectHistorySession,
  shownMonoSessionIdRef,
  monoViewIdRef,
  closeMonoView,
  setSidebarTab,
  setMonoOverviewTab,
  setMonoOverviewDocument,
  setMonoOverviewOpen,
  setMonoShownSession,
  setMonoShownSessionFocused,
  setProjectTerminalFocused,
  setComposerFocused,
}: Options) {
  const onOpenMonoLaunchedSession = useCallback(
    async (sessionId: string) => {
      const session = await ensureOpenSession(sessionId);
      if (!session) throw new Error(t("session.unavailable.lead"));
      closeMonoView();
      setSidebarTab("sessions", session.cwd);
      await onSelectHistorySession(sessionId);
    },
    [
      ensureOpenSession,
      closeMonoView,
      setSidebarTab,
      onSelectHistorySession,
      t,
    ],
  );

  // A launched session opens over the overview, where it can be followed,
  // answered or stopped without leaving the chat. Back lands on every session
  // the Mono started; opening the one already shown hides it again.
  const showMonoLaunchedSession = useCallback(
    async (monoSessionId: string, launchedId: string) => {
      if (shownMonoSessionIdRef.current === launchedId) {
        setMonoShownSession(null);
        return;
      }
      // Load it first, then switch in one step: the overview goes straight
      // from what it shows to this session, never through the list.
      const session = await ensureOpenSession(launchedId).catch(() => null);
      if (monoViewIdRef.current !== monoSessionId) return;
      setMonoOverviewTab("sessions");
      setMonoOverviewDocument(null);
      setMonoOverviewOpen(true);
      // One that is gone leaves the sessions list open, which says so.
      if (!session) {
        setMonoShownSession(null);
        return;
      }
      setMonoShownSession(launchedId);
      setMonoShownSessionFocused(true);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
    },
    [
      ensureOpenSession,
      monoViewIdRef,
      setComposerFocused,
      setMonoOverviewDocument,
      setMonoOverviewOpen,
      setMonoOverviewTab,
      setMonoShownSession,
      setMonoShownSessionFocused,
      setProjectTerminalFocused,
      shownMonoSessionIdRef,
    ],
  );

  const onOpenMonoSession = useCallback(
    (
      monoSessionId: string,
      _turnId: string,
      _blocks: Block[],
      launchedId: string,
    ) => showMonoLaunchedSession(monoSessionId, launchedId),
    [showMonoLaunchedSession],
  );

  return {
    onOpenMonoLaunchedSession,
    showMonoLaunchedSession,
    onOpenMonoSession,
  };
}
