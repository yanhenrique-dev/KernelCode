import {
  useCallback,
  type RefObject,
  type Dispatch,
  type SetStateAction,
} from "react";

import { flushSync } from "react-dom";

import { confirmReload } from "../data/appLifecycle";
import { logError } from "../../shared/lib/log";
import type {
  EditorNavigation,
  OpenFileFn,
} from "../../features/search/model/search";
import {
  rememberOpenedFile,
  resolveFileOpenRequest,
} from "../../features/files/model/fileIndex";
import { loadFileTabMode } from "../../features/settings/model/settings";
import {
  newEditorWorkspaceTab,
  newFileTab,
  openEditorTab,
  openWorkspaceFile,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import type { Session } from "../../features/sessions/model/session";

type Options = {
  setSearchViewOpen: Dispatch<SetStateAction<boolean>>;
  setInboxViewOpen: Dispatch<SetStateAction<boolean>>;
  setNotesViewOpen: Dispatch<SetStateAction<boolean>>;
  setAutomationsViewOpen: Dispatch<SetStateAction<boolean>>;
  setSidebarTab: (tab: "files") => void;
  openFilePicker: (query?: string) => void;
  openFilesSearch: () => void;
  dirtyFilesRef: RefObject<Set<string>>;
};

/**
 * The quick-open/command-palette and reload entry points shared by the menu,
 * the title bar and the global shortcuts.
 */
export function useFilePickerActions({
  setSearchViewOpen,
  setInboxViewOpen,
  setNotesViewOpen,
  setAutomationsViewOpen,
  setSidebarTab,
  openFilePicker,
  openFilesSearch,
  dirtyFilesRef,
}: Options) {
  const onGoToFile = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setNotesViewOpen(false);
    setAutomationsViewOpen(false);
    openFilePicker("");
  }, [
    openFilePicker,
    setAutomationsViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setSearchViewOpen,
  ]);

  const onOpenCommandPalette = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setNotesViewOpen(false);
    setAutomationsViewOpen(false);
    openFilePicker(">");
  }, [
    openFilePicker,
    setAutomationsViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setSearchViewOpen,
  ]);

  const onReload = useCallback(() => {
    void (async () => {
      if (!(await confirmReload(dirtyFilesRef.current.size > 0))) return;
      window.location.reload();
    })().catch(logError);
  }, [dirtyFilesRef]);

  const onFindInProject = useCallback(() => {
    setSearchViewOpen(false);
    setInboxViewOpen(false);
    setNotesViewOpen(false);
    setAutomationsViewOpen(false);
    setSidebarTab("files");
    openFilesSearch();
  }, [
    openFilesSearch,
    setAutomationsViewOpen,
    setInboxViewOpen,
    setNotesViewOpen,
    setSearchViewOpen,
    setSidebarTab,
  ]);

  return { onGoToFile, onOpenCommandPalette, onReload, onFindInProject };
}

type FileOpenOptions = {
  gitCwdRef: RefObject<string>;
  sidebarCwdRef: RefObject<string>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  sessionsRef: RefObject<Session[]>;
  insertBesideActive: (
    tabs: WorkspaceTab[],
    tab: WorkspaceTab,
    cwd?: string,
  ) => WorkspaceTab[];
  activateTab: (tabId: string, paneId?: string) => void;
  closeMonoView: () => void;
  requestEditorNavigation: (path: string, navigation: EditorNavigation) => void;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setActiveTabId: (id: string) => void;
  setProjectTerminalFocused: Dispatch<SetStateAction<boolean>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
};

/** Opens a file from the quick-open palette, the tree or a transcript link. */
export function useFileOpenAction({
  gitCwdRef,
  sidebarCwdRef,
  tabsRef,
  activeTabIdRef,
  sessionsRef,
  insertBesideActive,
  activateTab,
  closeMonoView,
  requestEditorNavigation,
  setTabs,
  setActiveTabId,
  setProjectTerminalFocused,
  setComposerFocused,
}: FileOpenOptions) {
  return useCallback<OpenFileFn>(
    (path, navigation, options) => {
      closeMonoView();
      void (async () => {
        const fileCwd = gitCwdRef.current;
        const fileProjectCwd = sidebarCwdRef.current;
        const resolved = await resolveFileOpenRequest(fileCwd, path, options);
        rememberOpenedFile(fileCwd, resolved);
        const tab = tabsRef.current.find(
          (entry) => entry.id === activeTabIdRef.current,
        );
        if (!tab) return;
        const file = newFileTab(
          resolved,
          fileCwd,
          false,
          undefined,
          fileProjectCwd,
        );
        const pin = !!options?.pin;
        if (loadFileTabMode() === "workspace") {
          // Built once: the updater may run twice in StrictMode.
          const created = newEditorWorkspaceTab(
            pin ? file : { ...file, preview: true },
          );
          let target: { tabId: string; paneId?: string } | undefined;
          // Select inside the updater, not from `tabsRef`: two opens resuming
          // before a render would otherwise both miss the preview and append
          // twice. flushSync runs the updater now so `target` is set below.
          flushSync(() => {
            setTabs((prev) => {
              const result = openWorkspaceFile(
                prev,
                file,
                created,
                (tabs, tab) => insertBesideActive(tabs, tab, fileProjectCwd),
                pin,
              );
              target = result;
              return result.tabs;
            });
          });
          if (target?.paneId) activateTab(target.tabId, target.paneId);
          else if (target) setActiveTabId(target.tabId);
          setProjectTerminalFocused(false);
          setComposerFocused(false);
          if (navigation) requestEditorNavigation(resolved, navigation);
          return;
        }
        setTabs((prev) =>
          prev.map((entry) => {
            if (entry.id !== tab.id) return entry;
            const focusedSession = sessionsRef.current.find(
              (session) => session.id === entry.focusedId,
            );
            return openEditorTab(entry, file, {
              split: focusedSession?.blocks.length === 0 ? "left" : "right",
              pin,
            });
          }),
        );
        if (navigation) requestEditorNavigation(resolved, navigation);
        setComposerFocused(false);
      })().catch(logError);
    },
    [
      activateTab,
      activeTabIdRef,
      closeMonoView,
      gitCwdRef,
      insertBesideActive,
      requestEditorNavigation,
      sessionsRef,
      setActiveTabId,
      setComposerFocused,
      setProjectTerminalFocused,
      setTabs,
      sidebarCwdRef,
      tabsRef,
    ],
  );
}
