import { startTransition, useCallback } from "react";

import { firstEnabledHarness } from "../../features/sessions/model/models";
import { newSession } from "../../features/sessions/model/session";
import { isViewTab, nextDisplayedTabAfterClose } from "../../features/workspace/model/appViewTabs";
import { isFilesystemTab, leaf, leafIds } from "../../features/workspace/model/layout";
import { sameProjectPath } from "../../features/projects/model/recents";
import { worktreeFocus } from "../../features/source-control/model/worktreeFocus";
import type { Translate } from "../../shared/lib/locale";
import { isBlankWorkspaceTab } from "../model/titleTabFacts";
import type { WorkspaceTabLifecycleOptions } from "./useWorkspaceTabLifecycleOptions";

/**
 * Clearing one tab back to a blank session, reusing the session's provider
 * defaults and staying in the tab's worktree.
 */
export function useWorkspaceTabLifecycleClear(
  options: WorkspaceTabLifecycleOptions,
  t: Translate,
) {
  const {
    tabsRef,
    sessionsRef,
    dirtyFilesRef,
    displayedTabNavigation,
    tabWorkspace,
    persistSession,
    rememberRemoteSession,
    rememberRemotePendingWorktree,
    refreshHistory,
    setTabs,
    setSessions,
    setDirtyFiles,
    setComposerFocused,
    confirmDiscard,
    sidebarCwd,
  } = options;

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

  return { onClearTabSession };
}
