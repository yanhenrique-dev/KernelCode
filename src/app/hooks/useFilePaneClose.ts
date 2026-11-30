import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { basename } from "../../platform/tauri/fs";
import type { Session } from "../../features/sessions/model/session";
import { newSession } from "../../features/sessions/model/session";
import { firstEnabledHarness } from "../../features/sessions/model/models";
import {
  confirmCloseTerminal,
  confirmCloseTerminals,
} from "../../features/terminal/model/terminalClose";
import {
  findSurfacePane,
  firstLeafId,
  isFilesystemTab,
  leaf,
  removePane,
  siblingLeafId,
  surfacePanes,
  withSurfacePanes,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { nextDisplayedTabAfterClose } from "../../features/workspace/model/appViewTabs";
import {
  planWorkspaceTabClose,
  type WorkspaceTabCloseScope,
} from "../../features/workspace/model/workspaceTabGroups";
import { useLocale } from "../../shared/lib/locale";
import type { DisplayedTabNavigation } from "./useDisplayedTabClose";

type Options = {
  tabsRef: RefObject<WorkspaceTab[]>;
  sessionsRef: RefObject<Session[]>;
  activeTabId: string;
  dirtyFilesRef: RefObject<Set<string>>;
  displayedTabNavigation: RefObject<DisplayedTabNavigation>;
  projectCwd: string;
  tabCloseScope: WorkspaceTabCloseScope;
  tabWorktreeOf: (tab: WorkspaceTab) => string | null;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setDirtyFiles: Dispatch<SetStateAction<Set<string>>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  onCloseTab: (
    id: string,
    options?: { confirmedTerminalIds?: string[] },
  ) => void;
  confirmDiscard: (message: string) => Promise<boolean>;
};

/** Closing one file, or every other file, inside an editor pane. */
export function useFilePaneClose({
  tabsRef,
  sessionsRef,
  activeTabId,
  dirtyFilesRef,
  displayedTabNavigation,
  projectCwd,
  tabCloseScope,
  tabWorktreeOf,
  setTabs,
  setSessions,
  setDirtyFiles,
  setComposerFocused,
  onCloseTab,
  confirmDiscard,
}: Options) {
  const { t } = useLocale();

  const onCloseFile = useCallback(
    (paneId: string, fileId: string) => {
      const tab = tabsRef.current.find((entry) =>
        findSurfacePane(entry, paneId),
      );
      if (!tab) return;
      const found = findSurfacePane(tab, paneId);
      if (!found) return;
      const { kind, pane } = found;
      const index = pane.files.findIndex((file) => file.id === fileId);
      if (index < 0) return;
      const file = pane.files[index];
      const needsUnsavedConfirm =
        isFilesystemTab(file) && dirtyFilesRef.current.has(fileId);

      const finishClose = () => {
        const files = pane.files.filter((entry) => entry.id !== fileId);
        let nextFocus = tab.focusedId;
        let nextLayout = tab.layout;
        let nextPanes = surfacePanes(tab, kind);
        if (files.length > 0) {
          nextFocus = paneId;
          const activeFileId =
            pane.activeFileId === fileId
              ? files[Math.min(index, files.length - 1)].id
              : pane.activeFileId;
          nextPanes = nextPanes.map((entry) =>
            entry.id === paneId ? { ...entry, files, activeFileId } : entry,
          );
        } else {
          const sibling = siblingLeafId(tab.layout, paneId);
          const withoutPane = removePane(tab.layout, paneId);
          if (!withoutPane) {
            setDirtyFiles((prev) => {
              const next = new Set(prev);
              next.delete(fileId);
              return next;
            });
            const closePlan = planWorkspaceTabClose({
              tabs: tabsRef.current,
              sessions: sessionsRef.current,
              closingTabId: tab.id,
              scope: tabCloseScope,
              worktreeOf: tabWorktreeOf,
            });
            if (closePlan.action === "close") {
              onCloseTab(
                tab.id,
                file.terminal ? { confirmedTerminalIds: [fileId] } : undefined,
              );
              return;
            }
            const seed = sessionsRef.current[0];
            const harness = firstEnabledHarness(
              file.cwd || projectCwd,
              seed?.harness ?? "opencode",
            );
            const keepsProvider = harness === seed?.harness;
            const session = newSession(
              harness,
              file.cwd || projectCwd,
              keepsProvider ? seed?.model : undefined,
              seed?.runtimeMode,
              keepsProvider ? seed?.modelSettings : undefined,
            );
            setSessions((prev) => [...prev, session]);
            setTabs((prev) =>
              prev.map((entry) =>
                entry.id === tab.id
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
            const navigation = displayedTabNavigation.current;
            const nextId = nextDisplayedTabAfterClose(
              navigation.tabs,
              navigation.activeId,
              tab.id,
            );
            if (nextId) navigation.select?.(nextId);
            return;
          }
          nextLayout = withoutPane;
          nextFocus =
            tab.focusedId === paneId
              ? (sibling ?? firstLeafId(withoutPane))
              : tab.focusedId;
          nextPanes = nextPanes.filter((entry) => entry.id !== paneId);
        }

        setTabs((prev) =>
          prev.map((entry) =>
            entry.id === tab.id
              ? withSurfacePanes(
                  {
                    ...entry,
                    layout: nextLayout,
                    focusedId: nextFocus,
                  },
                  kind,
                  nextPanes,
                )
              : entry,
          ),
        );
        setDirtyFiles((prev) => {
          const next = new Set(prev);
          next.delete(fileId);
          return next;
        });
        if (tab.id === activeTabId && files.length === 0) {
          setComposerFocused(
            sessionsRef.current.some((session) => session.id === nextFocus),
          );
        }
      };

      void (async () => {
        if (needsUnsavedConfirm) {
          const ok = await confirmDiscard(
            t("app.file.close_unsaved", { name: basename(file.path) }),
          );
          if (!ok) return;
        }
        if (file.terminal) {
          const ok = await confirmCloseTerminal(file);
          if (!ok) return;
        }
        finishClose();
      })();
    },
    [
      activeTabId,
      confirmDiscard,
      displayedTabNavigation,
      dirtyFilesRef,
      onCloseTab,
      projectCwd,
      sessionsRef,
      setComposerFocused,
      setDirtyFiles,
      setSessions,
      setTabs,
      t,
      tabCloseScope,
      tabWorktreeOf,
      tabsRef,
    ],
  );

  const onCloseOtherFiles = useCallback(
    (paneId: string, fileId: string) => {
      const tab = tabsRef.current.find((entry) =>
        findSurfacePane(entry, paneId),
      );
      if (!tab) return;
      const found = findSurfacePane(tab, paneId);
      if (!found?.pane.files.some((file) => file.id === fileId)) return;
      const closingFiles = found.pane.files.filter(
        (file) => file.id !== fileId,
      );
      if (closingFiles.length === 0) return;
      const closingIds = new Set(closingFiles.map((file) => file.id));
      const unsaved = closingFiles.filter(
        (file) => isFilesystemTab(file) && dirtyFilesRef.current.has(file.id),
      );
      const terminals = closingFiles.filter((file) => file.terminal);

      const finishClose = () => {
        setTabs((prev) =>
          prev.map((entry) => {
            if (entry.id !== tab.id) return entry;
            const current = findSurfacePane(entry, paneId);
            if (!current?.pane.files.some((file) => file.id === fileId)) {
              return entry;
            }
            return withSurfacePanes(
              { ...entry, focusedId: paneId },
              current.kind,
              surfacePanes(entry, current.kind).map((pane) =>
                pane.id === paneId
                  ? {
                      ...pane,
                      files: pane.files.filter(
                        (file) => !closingIds.has(file.id),
                      ),
                      activeFileId: fileId,
                    }
                  : pane,
              ),
            );
          }),
        );
        setDirtyFiles((prev) => {
          const next = new Set(prev);
          for (const id of closingIds) next.delete(id);
          return next;
        });
      };

      void (async () => {
        if (unsaved.length > 0) {
          const ok = await confirmDiscard(t("app.confirm.close_others"));
          if (!ok) return;
        }
        if (terminals.length > 0) {
          const ok = await confirmCloseTerminals(terminals);
          if (!ok) return;
        }
        finishClose();
      })();
    },
    [confirmDiscard, dirtyFilesRef, setDirtyFiles, setTabs, t, tabsRef],
  );

  return { onCloseFile, onCloseOtherFiles };
}
