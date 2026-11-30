import { useEffect, type RefObject } from "react";

import type { ProjectReturnMemory } from "../../features/projects/model/projectReturn";
import type { Session } from "../../features/sessions/model/session";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import {
  closeBusyWindow,
  closeCurrentWindow,
  hasInFlightSessions,
  persistQuitState,
  setQuitWorkspace,
} from "../data/appLifecycle";
import type {
  DockSide,
  ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import { getCurrentWindow } from "../../platform/tauri/window";
import { confirmActionOrCancel } from "../../shared/lib/dialogs";
import { logError } from "../../shared/lib/log";
import { trNow } from "../model/localeNow";

/**
 * Unsaved-work confirmation through the app dialog. The watchdog resolves as
 * "no" when no host is mounted (for example during unmount), so a tab or
 * window is never closed behind a dialog that cannot be seen.
 */
export function confirmDiscardUnsaved(message: string): Promise<boolean> {
  return confirmActionOrCancel(message, {
    title: trNow("lifecycle.discard_title"),
    kind: "warning",
    okLabel: trNow("git.confirm.discard_label"),
    cancelLabel: trNow("settings.common.cancel"),
  });
}

/** The boot workspace belongs to the first window; secondary windows must not
 * overwrite it with their own tabs on every autosave. */
export function isPrimaryWindow(): boolean {
  try {
    return getCurrentWindow().label === "main";
  } catch {
    return true;
  }
}

type Options = {
  dirtyFilesRef: RefObject<Set<string>>;
  sessionsRef: RefObject<Session[]>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  projectCwdRef: RefObject<string>;
  projectTerminalsRef: RefObject<ProjectTerminalDock[]>;
  lastDockSideRef: RefObject<DockSide | null>;
  readProjectReturnMemory: () => ProjectReturnMemory;
  flushHarnessEvents: () => void;
  keepWorkspaceTab: (tab: WorkspaceTab) => boolean;
};

/**
 * Owns the native close-request handshake: the discard confirmation, the
 * in-flight window takeover and the last workspace save before the window
 * disappears.
 */
export function useWindowCloseGuard({
  dirtyFilesRef,
  sessionsRef,
  tabsRef,
  activeTabIdRef,
  projectCwdRef,
  projectTerminalsRef,
  lastDockSideRef,
  readProjectReturnMemory,
  flushHarnessEvents,
  keepWorkspaceTab,
}: Options) {
  useEffect(() => {
    let unlistenClose: (() => void) | undefined;
    let disposed = false;
    const releaseQuit = setQuitWorkspace(
      () => sessionsRef.current,
      () => tabsRef.current,
      () => activeTabIdRef.current,
      () => projectCwdRef.current,
      () => projectTerminalsRef.current,
      readProjectReturnMemory,
      flushHarnessEvents,
      () => lastDockSideRef.current,
      keepWorkspaceTab,
    );
    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        // Listening here makes close our job. Letting the default path run
        // calls JS `window.destroy`, which Tauri denies without a permission.
        event.preventDefault();
        if (
          dirtyFilesRef.current.size > 0 &&
          !(await confirmDiscardUnsaved(trNow("lifecycle.quit_unsaved")))
        ) {
          return;
        }
        if (hasInFlightSessions(sessionsRef.current)) {
          flushHarnessEvents();
          void closeBusyWindow().catch(logError);
          return;
        }
        if (!isPrimaryWindow()) {
          void closeCurrentWindow().catch(logError);
          return;
        }
        void persistQuitState(
          sessionsRef.current,
          tabsRef.current,
          activeTabIdRef.current,
          projectCwdRef.current,
          readProjectReturnMemory(),
          "unload",
          projectTerminalsRef.current,
          lastDockSideRef.current ?? undefined,
          keepWorkspaceTab,
        )
          .finally(() => {
            void closeCurrentWindow().catch(logError);
          })
          .catch(logError);
      })
      .then((fn) => {
        // listen() resolves asynchronously; a StrictMode cleanup can run before
        // that. Remove immediately if this effect is already gone.
        if (disposed) fn();
        else unlistenClose = fn;
      })
      .catch(logError);
    return () => {
      disposed = true;
      releaseQuit();
      unlistenClose?.();
    };
  }, [
    activeTabIdRef,
    dirtyFilesRef,
    flushHarnessEvents,
    keepWorkspaceTab,
    lastDockSideRef,
    projectCwdRef,
    projectTerminalsRef,
    readProjectReturnMemory,
    sessionsRef,
    tabsRef,
  ]);
}
