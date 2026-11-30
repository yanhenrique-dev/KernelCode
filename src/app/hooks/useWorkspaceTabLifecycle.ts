import {
  startTransition,
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { newSession, type Session } from "../../features/sessions/model/session";
import { firstEnabledHarness } from "../../features/sessions/model/models";
import { confirmCloseTerminals } from "../../features/terminal/model/terminalClose";
import {
  isViewTab,
  nextDisplayedTabAfterClose,
} from "../../features/workspace/model/appViewTabs";
import {
  closeLeaf,
  closeSurfacePanes,
  findSurfacePane,
  isFilesystemTab,
  leaf,
  leafIds,
  resetTabToSession,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import {
  planWorkspaceTabClose,
  type WorkspaceTabCloseScope,
} from "../../features/workspace/model/workspaceTabGroups";
import { sameProjectPath } from "../../features/projects/model/recents";
import { worktreeFocus } from "../../features/source-control/model/worktreeFocus";
import { useLocale } from "../../shared/lib/locale";
import { isBlankWorkspaceTab } from "../model/titleTabFacts";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

type Options = {
  activeTab: WorkspaceTab | undefined;
  tabsRef: RefObject<WorkspaceTab[]>;
  sessionsRef: RefObject<Session[]>;
  activeTabIdRef: RefObject<string>;
  dirtyFilesRef: RefObject<Set<string>>;
  displayedTabNavigation: RefObject<DisplayedTabNavigation>;
  insetLayoutRef: RefObject<boolean>;
  monoViewIdRef: RefObject<string | null>;
  tabCloseScope: WorkspaceTabCloseScope;
  tabWorktreeOf: (tab: WorkspaceTab) => string | null;
  tabWorkspace: (
    tab: WorkspaceTab,
    sessions: readonly Session[],
  ) => string | null | undefined;
  projectCwd: string;
  sidebarCwd: string;
  closeMonoView: () => void;
  onCloseTab: (
    id: string,
    options?: { confirmedTerminalIds?: string[] },
  ) => void;
  onCloseTabs: (
    ids: string[],
    fallbackId: string,
    options?: { confirmed?: boolean },
  ) => void;
  onCloseFile: (paneId: string, fileId: string) => void;
  persistSession: (session: Session | undefined) => void;
  rememberRemoteSession: (id: string) => void;
  rememberRemotePendingWorktree: (id: string) => void;
  refreshHistory: (cwd: string) => void;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setDirtyFiles: Dispatch<SetStateAction<Set<string>>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  confirmDiscard: (message: string) => Promise<boolean>;
};

/**
 * Clearing a tab back to a blank session, closing every tab, and closing the
 * focused pane or a title-bar tab. These all sit on top of the single-tab and
 * file close hooks, so they compose the primitives instead of re-planning a
 * close themselves.
 */
export function useWorkspaceTabLifecycle({
  activeTab,
  tabsRef,
  sessionsRef,
  activeTabIdRef,
  dirtyFilesRef,
  displayedTabNavigation,
  insetLayoutRef,
  monoViewIdRef,
  tabCloseScope,
  tabWorktreeOf,
  tabWorkspace,
  projectCwd,
  sidebarCwd,
  closeMonoView,
  onCloseTab,
  onCloseTabs,
  onCloseFile,
  persistSession,
  rememberRemoteSession,
  rememberRemotePendingWorktree,
  refreshHistory,
  setTabs,
  setSessions,
  setDirtyFiles,
  setComposerFocused,
  confirmDiscard,
}: Options) {
  const { t } = useLocale();

  const seedSession = useCallback((cwd: string) => {
    const seed = sessionsRef.current[0];
    const harness = firstEnabledHarness(cwd, seed?.harness ?? "opencode");
    const keepsProvider = harness === seed?.harness;
    return newSession(
      harness,
      cwd,
      keepsProvider ? seed?.model : undefined,
      seed?.runtimeMode,
      keepsProvider ? seed?.modelSettings : undefined,
    );
  }, [sessionsRef]);

  const onClearTabSession = useCallback(
    (id: string, opts?: { confirmed?: boolean; selectNeighbor?: boolean }) => {
      const tab = tabsRef.current.find((entry) => entry.id === id);
      if (!tab) return;
      const navigation = displayedTabNavigation.current;
      const neighborId = opts?.selectNeighbor
        ? nextDisplayedTabAfterClose(navigation.tabs, navigation.activeId, id)
        : undefined;
      const selectNeighbor = () => {
        if (neighborId) navigation.select?.(neighborId);
      };
      if (isBlankWorkspaceTab(tab, sessionsRef.current)) {
        selectNeighbor();
        return;
      }

      const closingFiles = [
        ...tab.editorPanes.flatMap((pane) => pane.files),
        ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
      ];
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );

      const oldSessionId = leafIds(tab.layout).find((paneId) =>
        sessionsRef.current.some((session) => session.id === paneId),
      );
      const oldSession = sessionsRef.current.find(
        (session) => session.id === oldSessionId,
      );
      if (!oldSession) return;

      const clear = () => {
        persistSession(oldSession);
        for (const shellId of leafIds(tab.layout)) {
          rememberRemoteSession(shellId);
          rememberRemotePendingWorktree(shellId);
        }

        // The blank replacement stays in the tab's worktree, so clearing the
        // last tab there does not switch the workspace back to the project.
        const workspace = tabWorkspace(tab, sessionsRef.current);
        const focus = worktreeFocus(oldSession.cwd);
        const harness = firstEnabledHarness(
          oldSession.cwd,
          oldSession.harness,
        );
        const keepsProvider = harness === oldSession.harness;
        const session = {
          ...newSession(
            harness,
            oldSession.cwd,
            keepsProvider ? oldSession.model : undefined,
            oldSession.runtimeMode,
            keepsProvider ? oldSession.modelSettings : undefined,
          ),
          ...(workspace && !sameProjectPath(workspace, oldSession.cwd)
            ? {
                worktreeCwd: workspace,
                branch:
                  (focus && sameProjectPath(focus.path, workspace)
                    ? focus.branch
                    : undefined) ??
                  (oldSession.worktreeCwd &&
                  sameProjectPath(oldSession.worktreeCwd, workspace)
                    ? oldSession.branch
                    : undefined) ??
                  undefined,
              }
            : {}),
        };

        setSessions((prev) => [...prev, session]);
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of closingFiles) updated.delete(file.id);
          return updated;
        });
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === id
              ? {
                  ...entry,
                  layout: leaf(session.id),
                  focusedId: session.id,
                  editorPanes: [],
                  terminalPanes: [],
                  diffOpen: false,
                  diffFocused: false,
                }
              : entry,
          ),
        );
        setComposerFocused(true);
        void refreshHistory(sidebarCwd);
        selectNeighbor();
      };
      // A view tab opens in a transition; clearing alongside it keeps the
      // blank tab from painting before the view.
      const finishClear = () => {
        if (neighborId && isViewTab(neighborId)) startTransition(clear);
        else clear();
      };

      // The caller already confirmed unsaved files.
      if (unsaved.length === 0 || opts?.confirmed) {
        finishClear();
        return;
      }
      void confirmDiscard(t("app.confirm.close_conversation")).then(
        (ok) => ok && finishClear(),
      );
    },
    [
      confirmDiscard,
      dirtyFilesRef,
      displayedTabNavigation,
      persistSession,
      refreshHistory,
      rememberRemotePendingWorktree,
      rememberRemoteSession,
      sessionsRef,
      setComposerFocused,
      setDirtyFiles,
      setSessions,
      setTabs,
      sidebarCwd,
      t,
      tabWorkspace,
      tabsRef,
    ],
  );

  // The workspace always keeps one tab, so close every other tab and reset
  // the active one to a blank session. `scope` limits this to those tabs,
  // such as the ones the title bar shows. Every confirmation runs before
  // any tab changes, so a cancelled prompt leaves all tabs.
  const onCloseEveryTab = useCallback(
    (scope?: readonly string[]) => {
      const inScope = scope ? new Set(scope) : null;
      const tab = tabsRef.current.find(
        (entry) => entry.id === activeTabIdRef.current,
      );
      if (!tab || (inScope && !inScope.has(tab.id))) return;

      const otherIds = tabsRef.current
        .filter((entry) => entry.id !== tab.id)
        .filter((entry) => !inScope || inScope.has(entry.id))
        .map((entry) => entry.id);
      const keptFiles = [
        ...tab.editorPanes.flatMap((pane) => pane.files),
        ...(tab.terminalPanes ?? []).flatMap((pane) => pane.files),
      ];
      const closingFiles = [
        ...tabsRef.current
          .filter((entry) => otherIds.includes(entry.id))
          .flatMap((entry) => [
            ...entry.editorPanes.flatMap((pane) => pane.files),
            ...(entry.terminalPanes ?? []).flatMap((pane) => pane.files),
          ]),
        ...keptFiles,
      ];
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );
      const terminals = closingFiles.filter((file) => file.terminal);

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscard(t("app.confirm.close_tabs_files"));
          if (!ok) return;
        }
        if (terminals.length > 0) {
          const ok = await confirmCloseTerminals(terminals);
          if (!ok) return;
        }
        if (otherIds.length > 0) {
          onCloseTabs(otherIds, tab.id, { confirmed: true });
        }
        const hasSession = leafIds(tab.layout).some((paneId) =>
          sessionsRef.current.some((session) => session.id === paneId),
        );
        if (hasSession) {
          onClearTabSession(tab.id, { confirmed: true });
          return;
        }
        // The tab held no session: seed one so the workspace stays usable.
        const session = seedSession(keptFiles[0]?.cwd || projectCwd);
        setSessions((prev) => [...prev, session]);
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of keptFiles) updated.delete(file.id);
          return updated;
        });
        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === tab.id ? resetTabToSession(entry, session.id) : entry,
          ),
        );
        setComposerFocused(true);
      })();
    },
    [
      activeTabIdRef,
      confirmDiscard,
      dirtyFilesRef,
      onClearTabSession,
      onCloseTabs,
      projectCwd,
      seedSession,
      sessionsRef,
      setComposerFocused,
      setDirtyFiles,
      setSessions,
      setTabs,
      t,
      tabsRef,
    ],
  );

  const onCloseAllTabs = useCallback(() => {
    closeMonoView();
    const tab = tabsRef.current.find(
      (entry) => entry.id === activeTabIdRef.current,
    );
    if (!tab) return;

    // Stage one: files open in the active tab's editor panes close first.
    // Only when none are open does the command close every workspace tab.
    const editorFiles = tab.editorPanes.flatMap((pane) => pane.files);
    if (editorFiles.length > 0) {
      const remaining = closeSurfacePanes(tab, "editor");
      if (!remaining) {
        const closePlan = planWorkspaceTabClose({
          tabs: tabsRef.current,
          sessions: sessionsRef.current,
          closingTabId: tab.id,
          scope: tabCloseScope,
          worktreeOf: tabWorktreeOf,
        });
        if (closePlan.action === "close") {
          onCloseTab(tab.id);
          return;
        }
      }
      const unsaved = editorFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );

      const finishClose = () => {
        let nextTab: WorkspaceTab;
        let focusesSession: boolean;
        if (remaining) {
          nextTab = remaining;
          focusesSession = sessionsRef.current.some(
            (session) => session.id === remaining.focusedId,
          );
        } else {
          // The tab held only editor panes and must stay: seed a session.
          const session = seedSession(editorFiles[0].cwd || projectCwd);
          setSessions((prev) => [...prev, session]);
          nextTab = resetTabToSession(tab, session.id);
          focusesSession = true;
        }
        setTabs((prev) =>
          prev.map((entry) => (entry.id === tab.id ? nextTab : entry)),
        );
        setDirtyFiles((prev) => {
          const updated = new Set(prev);
          for (const file of editorFiles) updated.delete(file.id);
          return updated;
        });
        setComposerFocused(focusesSession);
      };

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscard(t("app.confirm.close_files"));
          if (!ok) return;
        }
        finishClose();
      })();
      return;
    }

    // Stage two: no files are open, so close every workspace tab.
    onCloseEveryTab();
  }, [
    activeTabIdRef,
    closeMonoView,
    confirmDiscard,
    dirtyFilesRef,
    onCloseEveryTab,
    onCloseTab,
    projectCwd,
    seedSession,
    sessionsRef,
    setComposerFocused,
    setDirtyFiles,
    setSessions,
    setTabs,
    t,
    tabCloseScope,
    tabWorktreeOf,
    tabsRef,
  ]);

  const onClosePane = useCallback(
    (sessionId?: string) => {
      if (monoViewIdRef.current) {
        closeMonoView();
        setComposerFocused(true);
        return;
      }
      // The project terminal is shared by every workspace tab in the project,
      // so pane and title-bar close buttons stay scoped to workspace tabs and
      // panes. Ctrl+W goes through onCloseFocused to reach the dock.
      if (!activeTab) return;
      const focusedSurface = findSurfacePane(activeTab, activeTab.focusedId);
      if (sessionId === undefined && focusedSurface) {
        onCloseFile(focusedSurface.pane.id, focusedSurface.pane.activeFileId);
        return;
      }
      const closingId = sessionId ?? activeTab.focusedId;
      const ids = leafIds(activeTab.layout);
      const sessionIds = ids.filter((paneId) =>
        sessionsRef.current.some((session) => session.id === paneId),
      );
      if (!sessionIds.includes(closingId)) return;
      const nextTab = closeLeaf(activeTab, closingId);
      if (!nextTab) {
        const closePlan = planWorkspaceTabClose({
          tabs: tabsRef.current,
          sessions: sessionsRef.current,
          closingTabId: activeTab.id,
          scope: tabCloseScope,
          worktreeOf: tabWorktreeOf,
        });
        if (closePlan.action === "keep") {
          onClearTabSession(activeTab.id, { selectNeighbor: true });
        } else {
          onCloseTab(activeTab.id);
        }
        return;
      }
      persistSession(sessionsRef.current.find((s) => s.id === closingId));
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? { ...t, layout: nextTab.layout, focusedId: nextTab.focusedId }
            : t,
        ),
      );
      if (closingId === activeTab.focusedId) {
        setComposerFocused(
          nextTab &&
            sessionsRef.current.some(
              (session) => session.id === nextTab.focusedId,
            ),
        );
      }
      void refreshHistory(sidebarCwd);
    },
    [
      activeTab,
      closeMonoView,
      monoViewIdRef,
      onClearTabSession,
      onCloseFile,
      onCloseTab,
      persistSession,
      refreshHistory,
      sessionsRef,
      setComposerFocused,
      setTabs,
      sidebarCwd,
      tabCloseScope,
      tabWorktreeOf,
      tabsRef,
    ],
  );

  const onCloseTitleTab = useCallback(
    (id: string) => {
      // The inset layout shows a Mono as its own tab, which closing another
      // tab leaves alone.
      if (!insetLayoutRef.current) closeMonoView();
      const closePlan = planWorkspaceTabClose({
        tabs: tabsRef.current,
        sessions: sessionsRef.current,
        closingTabId: id,
        scope: tabCloseScope,
        worktreeOf: tabWorktreeOf,
      });
      if (closePlan.action === "keep" && id === activeTabIdRef.current) {
        onClosePane();
        return;
      }
      onCloseTab(id);
    },
    [
      activeTabIdRef,
      closeMonoView,
      insetLayoutRef,
      onClosePane,
      onCloseTab,
      sessionsRef,
      tabCloseScope,
      tabWorktreeOf,
      tabsRef,
    ],
  );

  return {
    onClearTabSession,
    onCloseEveryTab,
    onCloseAllTabs,
    onClosePane,
    onCloseTitleTab,
  };
}
