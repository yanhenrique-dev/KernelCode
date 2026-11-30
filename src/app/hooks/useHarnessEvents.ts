import { useEffect, useState } from "react";
import { noteStreamApplied } from "../../features/sessions/model/streamingPerformance";
import { applyHarnessEvents } from "../../integrations/harness/core/apply";
import { SessionStateStore } from "../../features/sessions/model/sessionStateStore";
import { setSessionArchived } from "../../features/sessions/data/sessionStore";
import { loadIdleAgentLimit } from "../../features/settings/model/prefs";
import { configureHarnessIdlePark } from "../../integrations/harness/core/registry";
import { HarnessEventQueue } from "../model/harnessFlush";
import { leafIds, type WorkspaceTab } from "../../features/workspace/model/layout";
import type { Session } from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";

type ForegroundSurface = {
  standaloneSessionId?: string | null;
  sideSessionId?: string | null;
  workspaceVisible: boolean;
};

type Options = {
  tabsRef: { current: WorkspaceTab[] };
  activeTabIdRef: { current: string };
  foregroundSurfaceRef: { current: ForegroundSurface };
  setHistory: (update: (current: SessionSummary[]) => SessionSummary[]) => void;
  sessionState: SessionStateStore;
};

/** Queue of provider events with foreground-aware coalescing and CLI cap. */
export function useHarnessEvents({
  tabsRef,
  activeTabIdRef,
  foregroundSurfaceRef,
  setHistory,
  sessionState,
}: Options): [HarnessEventQueue] {
  const [harnessEvents] = useState<HarnessEventQueue>(
    () =>
      new HarnessEventQueue(
        (sessionId) => {
          const tab = tabsRef.current.find(
            (entry) => entry.id === activeTabIdRef.current,
          );
          // Standalone conversations live outside the workspace tab tree.
          return (
            foregroundSurfaceRef.current.standaloneSessionId === sessionId ||
            foregroundSurfaceRef.current.sideSessionId === sessionId ||
            (foregroundSurfaceRef.current.workspaceVisible &&
              !!tab &&
              (leafIds(tab.layout).includes(sessionId) ||
                tab.editorPanes.some((pane) =>
                  pane.files.some(
                    (file) =>
                      file.id === pane.activeFileId &&
                      file.agent?.sessionId === sessionId,
                  ),
                )))
          );
        },
        (batches) => {
          // Another client may have archived this session; the stored state
          // and the sidebar follow the server.
          for (const [id, events] of batches) {
            for (const event of events) {
              if (event.type !== "session.infoChanged") continue;
              if (event.archived === undefined) continue;
              void setSessionArchived(id, event.archived).catch(
                () => undefined,
              );
              setHistory((current) =>
                current.map((entry) =>
                  entry.id === id
                    ? { ...entry, archived: event.archived }
                    : entry,
                ),
              );
            }
          }
          const textOnly = [...batches.values()].every((events) =>
            events.every(
              (event) =>
                event.type === "message.delta" ||
                event.type === "reasoning.delta",
            ),
          );
          sessionState.update((current: Session[]) => {
            const updated = current.map((session: Session) => {
              const events = batches.get(session.id);
              if (!events) return session;
              const updated = applyHarnessEvents(session, events);
              noteStreamApplied(
                session.blocks,
                updated.blocks,
                events,
                harnessEvents.isForeground(session.id),
              );
              return updated;
            });
            return updated.some((session, index) => session !== current[index])
              ? updated
              : current;
          }, textOnly);
        },
      ),
  );

  // Cap warm agent CLIs, sparing the conversations on screen.
  useEffect(() => {
    configureHarnessIdlePark({
      limit: loadIdleAgentLimit,
      keep: harnessEvents.isForeground,
    });
  }, [harnessEvents]);

  return [harnessEvents];
}
