import {
  startTransition,
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { Session } from "../../features/sessions/model/session";
import {
  confirmCloseTerminals,
} from "../../features/terminal/model/terminalClose";
import { appViewForTab, isViewTab, monoForTab, nextDisplayedTabAfterClose } from "../../features/workspace/model/appViewTabs";
import {
  isFilesystemTab,
  leafIds,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import {
  planWorkspaceTabClose,
  type WorkspaceTabCloseScope,
} from "../../features/workspace/model/workspaceTabGroups";
import { useLocale } from "../../shared/lib/locale";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

type Options = {
  tabsRef: RefObject<WorkspaceTab[]>;
  sessionsRef: RefObject<Session[]>;
  activeTabIdRef: RefObject<string>;
  dirtyFilesRef: RefObject<Set<string>>;
  displayedTabNavigation: RefObject<DisplayedTabNavigation>;
  insetLayoutRef: RefObject<boolean>;
  tabCloseScope: WorkspaceTabCloseScope;
  tabWorktreeOf: (tab: WorkspaceTab) => string | null;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setDirtyFiles: Dispatch<SetStateAction<Set<string>>>;
  setActiveTabId: (id: string) => void;
  activateTab: (id: string) => void;
  persistSession: (session: Session | undefined) => void;
  rememberRemoteSession: (id: string) => void;
  rememberRemotePendingWorktree: (id: string) => void;
  refreshHistory: (cwd: string) => void;
  sidebarCwd: string;
  confirmDiscard: (message: string) => Promise<boolean>;
};

/** Closing one workspace tab, or a set of them with a fallback tab. */
export function useTabsClose({
  tabsRef,
  sessionsRef,
  activeTabIdRef,
  dirtyFilesRef,
  displayedTabNavigation,
  insetLayoutRef,
  tabCloseScope,
  tabWorktreeOf,
  setTabs,
  setDirtyFiles,
  setActiveTabId,
  activateTab,
  persistSession,
  rememberRemoteSession,
  rememberRemotePendingWorktree,
  refreshHistory,
  sidebarCwd,
  confirmDiscard,
}: Options) {
  const { t } = useLocale();

  const onCloseTab = useCallback(
    (id: string, options?: { confirmedTerminalIds?: string[] }) => {
      const current = tabsRef.current;
      const index = current.findIndex((tab) => tab.id === id);
      if (index < 0) return;
      const closePlan = planWorkspaceTabClose({
        tabs: current,
        sessions: sessionsRef.current,
        closingTabId: id,
        scope: tabCloseScope,
        worktreeOf: tabWorktreeOf,
      });
      if (closePlan.action === "keep") return;
      const closing = current[index];
      const closingFiles = [
        ...closing.editorPanes.flatMap((pane) => pane.files),
        ...(closing.terminalPanes ?? []).flatMap((pane) => pane.files),
      ];
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );
      const confirmed = new Set(options?.confirmedTerminalIds ?? []);
      const terminals = closingFiles.filter(
        (file) => file.terminal && !confirmed.has(file.id),
      );

      const finishClose = () => {
        // The confirmation dialog can span a workspace edit. Committing the
        // tab list captured before it would drop tabs created meanwhile.
        if (tabsRef.current !== current) return;
        const nextActiveTabId = closePlan.nextActiveTabId;
        const next = current.filter((tab) => tab.id !== id);
        const gone = new Set(
          leafIds(closing.layout).filter((paneId) =>
            sessionsRef.current.some((session) => session.id === paneId),
          ),
        );
        for (const sessionId of gone) {
          persistSession(
            sessionsRef.current.find((session) => session.id === sessionId),
          );
          rememberRemoteSession(sessionId);
          rememberRemotePendingWorktree(sessionId);
        }
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of closingFiles) updated.delete(file.id);
          return updated;
        });
        if (id !== activeTabIdRef.current) {
          setTabs(next);
          void refreshHistory(sidebarCwd);
          return;
        }
        const navigation = displayedTabNavigation.current;
        // A view shown over this tab stays up; only the workspace beneath it
        // moves on.
        if (
          insetLayoutRef.current &&
          navigation.activeId !== id &&
          isViewTab(navigation.activeId)
        ) {
          setTabs(next);
          if (nextActiveTabId) setActiveTabId(nextActiveTabId);
          void refreshHistory(sidebarCwd);
          return;
        }
        const nextId = nextDisplayedTabAfterClose(
          navigation.tabs,
          navigation.activeId,
          id,
        );
        const close = () => {
          setTabs(next);
          // View tabs still need a valid workspace to return to underneath;
          // a Mono's opens over it, so it moves there without revealing it.
          if (nextActiveTabId) {
            if (nextId && monoForTab(nextId)) {
              setActiveTabId(nextActiveTabId);
            } else if (!nextId || appViewForTab(nextId)) {
              activateTab(nextActiveTabId);
            }
          }
          if (nextId) navigation.select?.(nextId);
        };
        // A view tab opens in a transition; closing alongside it keeps the
        // workspace beneath from painting between the two.
        if (nextId && isViewTab(nextId)) startTransition(close);
        else close();
        void refreshHistory(sidebarCwd);
      };

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscard(t("app.confirm.close_tab"));
          if (!ok) return;
        }
        if (terminals.length > 0) {
          const ok = await confirmCloseTerminals(terminals);
          if (!ok) return;
        }
        finishClose();
      })();
    },
    [
      activateTab,
      confirmDiscard,
      displayedTabNavigation,
      dirtyFilesRef,
      insetLayoutRef,
      persistSession,
      refreshHistory,
      rememberRemotePendingWorktree,
      rememberRemoteSession,
      sessionsRef,
      setActiveTabId,
      setDirtyFiles,
      setTabs,
      sidebarCwd,
      t,
      tabCloseScope,
      tabWorktreeOf,
      tabsRef,
    ],
  );

  const onCloseTabs = useCallback(
    (ids: string[], fallbackId: string, options?: { confirmed?: boolean }) => {
      const current = tabsRef.current;
      const closingIds = new Set(ids);
      const closing = current.filter((tab) => closingIds.has(tab.id));
      const fallback = current.find(
        (tab) => tab.id === fallbackId && !closingIds.has(tab.id),
      );
      if (!fallback || closing.length === 0) return;

      const closingFiles = closing.flatMap((tab) => [
        ...tab.editorPanes.flatMap((pane) => pane.files),
        ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
      ]);
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );
      const terminals = closingFiles.filter((file) => file.terminal);

      const finishClose = () => {
        if (tabsRef.current !== current) return;
        const sessionIds = new Set(
          closing.flatMap((tab) =>
            leafIds(tab.layout).filter((paneId) =>
              sessionsRef.current.some((session) => session.id === paneId),
            ),
          ),
        );
        for (const sessionId of sessionIds) {
          persistSession(
            sessionsRef.current.find((session) => session.id === sessionId),
          );
          rememberRemoteSession(sessionId);
          rememberRemotePendingWorktree(sessionId);
        }
        setDirtyFiles((prev) => {
          const next = new Set(prev);
          for (const file of closingFiles) next.delete(file.id);
          return next;
        });
        setTabs((prev) => prev.filter((tab) => !closingIds.has(tab.id)));
        if (closingIds.has(activeTabIdRef.current)) activateTab(fallback.id);
        void refreshHistory(sidebarCwd);
      };

      // The caller already confirmed unsaved files and terminals.
      if (options?.confirmed) {
        finishClose();
        return;
      }

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscard(t("app.confirm.close_selected"));
          if (!ok) return;
        }
        if (terminals.length > 0) {
          const ok = await confirmCloseTerminals(terminals);
          if (!ok) return;
        }
        finishClose();
      })();
    },
    [
      activateTab,
      activeTabIdRef,
      confirmDiscard,
      dirtyFilesRef,
      persistSession,
      refreshHistory,
      rememberRemotePendingWorktree,
      rememberRemoteSession,
      sessionsRef,
      setDirtyFiles,
      setTabs,
      sidebarCwd,
      t,
      tabsRef,
    ],
  );

  const onCloseOtherTabs = useCallback(() => {
    const current = tabsRef.current;
    const activeId = activeTabIdRef.current;
    if (!current.some((tab) => tab.id === activeId)) return;
    onCloseTabs(
      current.filter((tab) => tab.id !== activeId).map((tab) => tab.id),
      activeId,
    );
  }, [activeTabIdRef, onCloseTabs, tabsRef]);

  return { onCloseTab, onCloseTabs, onCloseOtherTabs };
}
