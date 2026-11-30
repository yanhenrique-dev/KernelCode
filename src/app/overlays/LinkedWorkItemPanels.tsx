import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type RefObject,
} from "react";

import type {
  LinkedWorkItem,
  Session,
} from "../../features/sessions/model/session";
import type { LinkedSessionUpdate } from "../../features/inbox/model/linkedSessionUpdates";
import {
  completeLinkedWorkItemUpdateCard,
  failLinkedWorkItemUpdateCard,
  pendingLinkedWorkItemUpdateCard,
  type LinkedWorkItemUpdateCard,
} from "../../features/inbox/model/linkedWorkItemActivity";
import { githubWorkItemThread } from "../../features/inbox/model/githubTasks";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import {
  leafIds,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { lazySurface } from "../../shared/ui/lazySurface";
import type { Translate } from "../../shared/lib/locale";

export const LinkedWorkItemPanel = lazySurface(async () => {
  const module = await import("../../features/inbox/ui/InboxView");
  return { default: module.LinkedWorkItemPanel };
});

export type LinkedWorkItemPanelState = {
  item: LinkedWorkItem;
  sessionId: string;
  cwd: string;
};

type PanelProps = ComponentProps<typeof LinkedWorkItemPanel>;

/**
 * Open work-item panels are tab-local chrome. The map survives tab switches so
 * a fetched issue and its UI state are not rebuilt, then drops panels whose
 * session left every open tab.
 */
export function useLinkedWorkItemPanels({
  tabs,
  activeTab,
}: {
  tabs: readonly WorkspaceTab[];
  activeTab?: WorkspaceTab;
}) {
  const [panels, setPanels] = useState<
    ReadonlyMap<string, LinkedWorkItemPanelState>
  >(() => new Map());
  const requestRef = useRef(0);
  const closePanel = useCallback((sessionId: string) => {
    requestRef.current += 1;
    setPanels((current) => {
      if (!current.has(sessionId)) return current;
      const next = new Map(current);
      next.delete(sessionId);
      return next;
    });
  }, []);
  /** Drops a panel whose session changed links, without cancelling a fetch. */
  const dismissPanel = useCallback((sessionId: string) => {
    setPanels((current) => {
      if (!current.has(sessionId)) return current;
      const next = new Map(current);
      next.delete(sessionId);
      return next;
    });
  }, []);
  const addPanel = useCallback((panel: LinkedWorkItemPanelState) => {
    setPanels((current) => {
      const next = new Map(current);
      // Reinsert the panel so it wins if its tab contains multiple sessions
      // with remembered panels.
      next.delete(panel.sessionId);
      next.set(panel.sessionId, panel);
      return next;
    });
  }, []);

  const activeTabSessionIds = activeTab ? leafIds(activeTab.layout) : [];
  const activePanel = activeTab
    ? (panels.get(activeTab.focusedId) ??
      [...panels.values()]
        .reverse()
        .find((panel) => activeTabSessionIds.includes(panel.sessionId)) ??
      null)
    : null;

  // Panels are tab-local UI. Keep mounted panels alive while their tab is in
  // the workspace so switching away preserves the fetched issue and its UI
  // state, then discard them when their session leaves every open tab.
  useEffect(() => {
    const openSessionIds = new Set(tabs.flatMap((tab) => leafIds(tab.layout)));
    setPanels((current) => {
      if ([...current.keys()].every((id) => openSessionIds.has(id))) {
        return current;
      }
      return new Map([...current].filter(([id]) => openSessionIds.has(id)));
    });
  }, [tabs]);

  return {
    panels,
    activePanel,
    requestRef,
    addPanel,
    closePanel,
    dismissPanel,
  };
}

/**
 * Opens a work-item panel after its session is on screen. A newer open or a
 * manual close wins over an older resolution.
 */
export function useLinkedWorkItemOpen({
  addPanel,
  requestRef,
  sessionsRef,
  history,
  sidebarCwd,
  closeAllViews,
  closeFilePicker,
  onSelectHistorySession,
}: {
  addPanel: (panel: LinkedWorkItemPanelState) => void;
  requestRef: RefObject<number>;
  sessionsRef: RefObject<Session[]>;
  history: readonly SessionSummary[];
  sidebarCwd: string;
  closeAllViews: () => void;
  closeFilePicker: () => void;
  onSelectHistorySession: (sessionId: string) => Promise<unknown>;
}) {
  return useCallback(
    (item: LinkedWorkItem, sessionId: string) => {
      const request = requestRef.current + 1;
      requestRef.current = request;
      closeFilePicker();
      closeAllViews();
      const cwd =
        sessionsRef.current.find((session) => session.id === sessionId)?.cwd ??
        history.find((session) => session.id === sessionId)?.cwd ??
        sidebarCwd;
      void onSelectHistorySession(sessionId).then(() => {
        if (requestRef.current !== request) return;
        if (!sessionsRef.current.some((session) => session.id === sessionId)) {
          return;
        }
        addPanel({ item, sessionId, cwd });
      });
    },
    [
      addPanel,
      closeAllViews,
      closeFilePicker,
      history,
      onSelectHistorySession,
      requestRef,
      sessionsRef,
      sidebarCwd,
    ],
  );
}

type UpdateNoticeOptions = {
  sessionsRef: RefObject<Session[]>;
  linkedSessionUpdatesRef: RefObject<ReadonlyMap<string, LinkedSessionUpdate>>;
  t: Translate;
  setSessions: (next: Session[]) => void;
};

/** The linked-work-item update card that a continued session reveals. */
export function useLinkedWorkItemUpdateNotice({
  sessionsRef,
  linkedSessionUpdatesRef,
  t,
  setSessions,
}: UpdateNoticeOptions) {
  const fetches = useRef(new Map<string, number>());
  const setLinkedWorkItemUpdateCard = useCallback(
    (
      sessionId: string,
      update: (
        card: LinkedWorkItemUpdateCard | undefined,
      ) => LinkedWorkItemUpdateCard | undefined,
    ) => {
      const previous = sessionsRef.current;
      const next = previous.map((session) => {
        if (session.id !== sessionId) return session;
        const card = update(session.linkedWorkItemUpdateCard);
        return card === session.linkedWorkItemUpdateCard
          ? session
          : { ...session, linkedWorkItemUpdateCard: card };
      });
      if (!next.some((session, index) => session !== previous[index])) return;
      sessionsRef.current = next;
      setSessions(next);
    },
    [sessionsRef, setSessions],
  );

  const revealLinkedSessionUpdate = useCallback(
    (sessionId: string, update: LinkedSessionUpdate) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (!session?.linkedWorkItem) return;
      if (
        session.linkedWorkItemUpdateCard?.updatedAt === update.updatedAt &&
        session.linkedWorkItemUpdateCard.status !== "error"
      ) {
        return;
      }
      if (fetches.current.get(sessionId) === update.updatedAt) {
        return;
      }
      const pending = pendingLinkedWorkItemUpdateCard(update);
      fetches.current.set(sessionId, update.updatedAt);
      // A stale/error card should not remain visible while fresh details load.
      // The session itself is already open; this request stays fully detached
      // from the navigation path.
      setLinkedWorkItemUpdateCard(sessionId, (current) =>
        current?.updatedAt === update.updatedAt && current.status === "ready"
          ? current
          : undefined,
      );

      void githubWorkItemThread(
        session.cwd,
        session.linkedWorkItem.repo,
        session.linkedWorkItem.kind,
        session.linkedWorkItem.number,
        { force: true },
      ).then(
        (thread) => {
          if (fetches.current.get(sessionId) !== pending.updatedAt) {
            return;
          }
          fetches.current.delete(sessionId);
          if (
            linkedSessionUpdatesRef.current.get(sessionId)?.updatedAt !==
            pending.updatedAt
          ) {
            return;
          }
          setLinkedWorkItemUpdateCard(sessionId, () =>
            completeLinkedWorkItemUpdateCard(pending, thread, t),
          );
        },
        () => {
          if (fetches.current.get(sessionId) !== pending.updatedAt) {
            return;
          }
          fetches.current.delete(sessionId);
          if (
            linkedSessionUpdatesRef.current.get(sessionId)?.updatedAt !==
            pending.updatedAt
          ) {
            return;
          }
          setLinkedWorkItemUpdateCard(sessionId, () =>
            failLinkedWorkItemUpdateCard(pending),
          );
        },
      );
    },
    [linkedSessionUpdatesRef, sessionsRef, setLinkedWorkItemUpdateCard, t],
  );

  return { setLinkedWorkItemUpdateCard, revealLinkedSessionUpdate };
}

type PanelsProps = {
  panels: readonly LinkedWorkItemPanelState[];
  activeSessionId?: string;
  hidden: boolean;
  repairSessions: PanelProps["repairSessions"];
  onRepairChecks: PanelProps["onRepairChecks"];
  onOpenInboxSession: (sessionId: string) => void;
  recents: PanelProps["recents"];
  onClosePanel: (sessionId: string) => void;
};

/** The stack of work-item panels floating over the workspace. */
export function LinkedWorkItemPanels({
  panels,
  activeSessionId,
  hidden,
  repairSessions,
  onRepairChecks,
  onOpenInboxSession,
  recents,
  onClosePanel,
}: PanelsProps) {
  return (
    <>
      {panels.map((panel) => (
        <LinkedWorkItemPanel
          repairSessions={repairSessions}
          onRepairChecks={onRepairChecks}
          onOpenSession={(sessionId) => {
            onClosePanel(panel.sessionId);
            onOpenInboxSession(sessionId);
          }}
          key={panel.sessionId}
          target={panel.item}
          cwd={panel.cwd}
          recents={recents}
          visible={!hidden && activeSessionId === panel.sessionId}
          onClose={() => onClosePanel(panel.sessionId)}
        />
      ))}
    </>
  );
}
