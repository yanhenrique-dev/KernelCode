import { useCallback } from "react";

import { confirmCloseTerminals } from "../../features/terminal/model/terminalClose";
import {
  closeSurfacePanes,
  isFilesystemTab,
  leafIds,
  resetTabToSession,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { planWorkspaceTabClose } from "../../features/workspace/model/workspaceTabGroups";
import type { Session } from "../../features/sessions/model/session";
import type { Translate } from "../../shared/lib/locale";
import type { WorkspaceTabLifecycleOptions } from "./useWorkspaceTabLifecycleOptions";

type SeedSession = (cwd: string) => Session;
type ClearTabSession = (
  id: string,
  opts?: { confirmed?: boolean; selectNeighbor?: boolean },
) => void;

/** Closing every other tab, or every tab after its editor files. */
export function useWorkspaceTabLifecycleCloseAll(
  options: WorkspaceTabLifecycleOptions,
  t: Translate,
  seedSession: SeedSession,
  onClearTabSession: ClearTabSession,
) {
  const {
    activeTabIdRef,
    tabsRef,
    sessionsRef,
    dirtyFilesRef,
    closeMonoView,
    onCloseTab,
    onCloseTabs,
    projectCwd,
    setTabs,
    setSessions,
    setDirtyFiles,
    setComposerFocused,
    confirmDiscard,
    tabCloseScope,
    tabWorktreeOf,
  } = options;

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

  return { onCloseEveryTab, onCloseAllTabs };
}
