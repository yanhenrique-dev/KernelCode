import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  leafIds,
  replaceLeafId,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { findOpenSessionTab } from "../../features/workspace/model/workspaceTabGroups";
import { isBlankSession } from "../../features/projects/model/projectReturn";
import { forgetHarnessSession } from "../../integrations/harness";
import type { Session } from "../../features/sessions/model/session";

type Options = {
  tabsRef: MutableRefObject<WorkspaceTab[]>;
  sessionsRef: MutableRefObject<Session[]>;
  activeTabIdRef: MutableRefObject<string>;
  loadedSessionCache: MutableRefObject<Map<string, Session>>;
  lastPersisted: MutableRefObject<Map<string, string>>;
  openingSessionIds: MutableRefObject<Set<string>>;
  sessionLoads: MutableRefObject<Map<string, Promise<Session | null>>>;
  sessionLoadEpochs: MutableRefObject<Map<string, number>>;
  setActiveTabId: (id: string) => void;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
};

/** Focus an open session, replace a blank pane, and invalidate cached loads. */
export function useSessionFocusActions({
  tabsRef,
  sessionsRef,
  activeTabIdRef,
  loadedSessionCache,
  lastPersisted,
  openingSessionIds,
  sessionLoads,
  sessionLoadEpochs,
  setActiveTabId,
  setTabs,
  setSessions,
  setComposerFocused,
}: Options) {
  const focusOpenSession = useCallback((sessionId: string) => {
    const tab = findOpenSessionTab(
      tabsRef.current,
      sessionsRef.current,
      sessionId,
    );
    if (!tab) return false;
    loadedSessionCache.current.delete(sessionId);
    setActiveTabId(tab.id);
    setTabs((prev) =>
      prev.map((entry) =>
        entry.id === tab.id ? { ...entry, focusedId: sessionId } : entry,
      ),
    );
    setComposerFocused(true);
    return true;
  }, [loadedSessionCache, sessionsRef, setActiveTabId, setComposerFocused, setTabs, tabsRef]);

  const replaceBlankPaneWithSession = useCallback((session: Session) => {
    const tab =
      tabsRef.current.find((entry) => entry.id === activeTabIdRef.current) ??
      tabsRef.current[0];
    if (!tab) return false;

    const paneId = isBlankSession(
      sessionsRef.current.find((entry) => entry.id === tab.focusedId),
    )
      ? tab.focusedId
      : leafIds(tab.layout).find((id) =>
          isBlankSession(sessionsRef.current.find((entry) => entry.id === id)),
        );
    if (!paneId || paneId === session.id) return false;

    lastPersisted.current.delete(paneId);
    {
      const blank = sessionsRef.current.find((entry) => entry.id === paneId);
      if (blank) void forgetHarnessSession(blank.harness, paneId);
    }
    setSessions((prev) => {
      const next = prev.filter((entry) => entry.id !== paneId);
      return next.some((entry) => entry.id === session.id)
        ? next
        : [...next, session];
    });
    setTabs((prev) =>
      prev.map((entry) =>
        entry.id === tab.id
          ? {
              ...entry,
              layout: replaceLeafId(entry.layout, paneId, session.id),
              focusedId: session.id,
            }
          : entry,
      ),
    );
    setActiveTabId(tab.id);
    setComposerFocused(true);
    return true;
  }, [activeTabIdRef, forgetHarnessSession, lastPersisted, sessionsRef, setActiveTabId, setComposerFocused, setSessions, setTabs, tabsRef]);

  const invalidateLoadedSession = useCallback((sessionId: string) => {
    openingSessionIds.current.delete(sessionId);
    loadedSessionCache.current.delete(sessionId);
    sessionLoads.current.delete(sessionId);
    sessionLoadEpochs.current.set(
      sessionId,
      (sessionLoadEpochs.current.get(sessionId) ?? 0) + 1,
    );
  }, [loadedSessionCache, openingSessionIds, sessionLoadEpochs, sessionLoads]);

  return { focusOpenSession, replaceBlankPaneWithSession, invalidateLoadedSession };
}
