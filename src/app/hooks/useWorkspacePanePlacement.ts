import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { HarnessId } from "../../features/sessions/model/session";
import {
  newDefaultSession,
  type Session,
} from "../../features/sessions/model/session";
import { isBlankSession } from "../../features/projects/model/projectReturn";
import {
  leafIds,
  type PaneEdge,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import {
  applyPlaceSessionOnPane,
  applyPlaceTabOnPane,
  type WorkspaceTabCloseScope,
} from "../../features/workspace/model/workspaceTabGroups";

type Options = {
  tabsRef: RefObject<WorkspaceTab[]>;
  sessionsRef: RefObject<Session[]>;
  projectCwdRef: RefObject<string>;
  lastPersisted: RefObject<Map<string, string>>;
  tabCloseScope: WorkspaceTabCloseScope;
  ensureOpenSession: (sessionId: string) => Promise<Session | null>;
  forgetHarnessSession: (harness: HarnessId, sessionId: string) => Promise<void>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setActiveTabId: (id: string) => void;
  setProjectTerminalFocused: Dispatch<SetStateAction<boolean>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
};

/** Dropping a session card or a whole tab onto a pane edge. */
export function useWorkspacePanePlacement({
  tabsRef,
  sessionsRef,
  projectCwdRef,
  lastPersisted,
  tabCloseScope,
  ensureOpenSession,
  forgetHarnessSession,
  setSessions,
  setTabs,
  setActiveTabId,
  setProjectTerminalFocused,
  setComposerFocused,
}: Options) {
  const onPlaceSessionOnPane = useCallback(
    async (sessionId: string, targetId: string, edge: PaneEdge) => {
      if (sessionId === targetId) return;
      const targetTab = tabsRef.current.find((tab) =>
        leafIds(tab.layout).includes(targetId),
      );
      if (!targetTab) return;

      const alreadyHere = leafIds(targetTab.layout).includes(sessionId);
      if (!alreadyHere) {
        const session = await ensureOpenSession(sessionId);
        if (!session) return;
      }

      const tab = tabsRef.current.find((entry) => entry.id === targetTab.id);
      if (!tab || !leafIds(tab.layout).includes(targetId)) return;

      const replaceTarget =
        !leafIds(tab.layout).includes(sessionId) &&
        isBlankSession(
          sessionsRef.current.find((entry) => entry.id === targetId),
        );

      if (replaceTarget) {
        lastPersisted.current.delete(targetId);
        const blank = sessionsRef.current.find(
          (entry) => entry.id === targetId,
        );
        if (blank) void forgetHarnessSession(blank.harness, targetId);
      }

      const result = applyPlaceSessionOnPane({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        sessionId,
        targetId,
        edge,
        replaceTarget,
        scope: tabCloseScope,
        createReplacement: (seed) =>
          newDefaultSession(
            seed?.cwd ?? projectCwdRef.current,
            seed?.runtimeMode,
          ),
      });
      if (!result) return;

      sessionsRef.current = result.sessions;
      tabsRef.current = result.tabs;
      setSessions(result.sessions);
      setTabs(result.tabs);
      setActiveTabId(result.activeTabId);
      setProjectTerminalFocused(false);
      setComposerFocused(true);
    },
    [
      ensureOpenSession,
      forgetHarnessSession,
      lastPersisted,
      projectCwdRef,
      sessionsRef,
      setActiveTabId,
      setComposerFocused,
      setProjectTerminalFocused,
      setSessions,
      setTabs,
      tabCloseScope,
      tabsRef,
    ],
  );

  const onPlaceTabOnPane = useCallback(
    (sourceTabId: string, targetId: string, edge: PaneEdge) => {
      const targetTab = tabsRef.current.find((tab) =>
        leafIds(tab.layout).includes(targetId),
      );
      if (!targetTab || targetTab.id === sourceTabId) return;

      const blankTarget = sessionsRef.current.find(
        (session) => session.id === targetId && isBlankSession(session),
      );
      const result = applyPlaceTabOnPane({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        sourceTabId,
        targetId,
        edge,
        replaceTarget: blankTarget != null,
      });
      if (!result) return;

      if (blankTarget) {
        lastPersisted.current.delete(blankTarget.id);
        void forgetHarnessSession(blankTarget.harness, blankTarget.id);
      }
      sessionsRef.current = result.sessions;
      tabsRef.current = result.tabs;
      setSessions(result.sessions);
      setTabs(result.tabs);
      setActiveTabId(result.activeTabId);
      setProjectTerminalFocused(false);
      setComposerFocused(
        result.sessions.some((session) => session.id === result.focusedId),
      );
    },
    [
      forgetHarnessSession,
      lastPersisted,
      sessionsRef,
      setActiveTabId,
      setComposerFocused,
      setProjectTerminalFocused,
      setSessions,
      setTabs,
      tabsRef,
    ],
  );

  return { onPlaceSessionOnPane, onPlaceTabOnPane };
}
