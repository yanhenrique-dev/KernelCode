import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { ProjectTerminalDock } from "../../features/projects/model/projectTerminal";
import {
  mapProjectTerminal,
  selectDockTerminal,
  withDockOpen,
} from "../../features/projects/model/projectTerminal";
import {
  withSurfacePanes,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";

type Options = {
  projectTerminalsRef: RefObject<ProjectTerminalDock[]>;
  tabsRef: RefObject<WorkspaceTab[]>;
  activeTabIdRef: RefObject<string>;
  focusProjectTerminal: () => void;
  setProjectTerminals: Dispatch<SetStateAction<ProjectTerminalDock[]>>;
  setProjectTerminalFocused: Dispatch<SetStateAction<boolean>>;
  setActiveTabId: (id: string) => void;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
};

/**
 * The footer's running-terminal rows: reveal a dock terminal, an in-tab
 * terminal or give focus back to the composer.
 */
export function useTerminalOverlayActions({
  projectTerminalsRef,
  tabsRef,
  activeTabIdRef,
  focusProjectTerminal,
  setProjectTerminals,
  setProjectTerminalFocused,
  setActiveTabId,
  setTabs,
  setComposerFocused,
}: Options) {
  return useCallback(
    (fileId: string) => {
      const dock = projectTerminalsRef.current.find((entry) =>
        entry.pane.files.some((file) => file.id === fileId),
      );
      if (dock) {
        if (dock.open) {
          setProjectTerminals((prev) =>
            mapProjectTerminal(prev, dock.projectPath, (entry) =>
              withDockOpen(entry, false),
            ),
          );
          setProjectTerminalFocused(false);
          return;
        }
        setProjectTerminals((prev) =>
          mapProjectTerminal(prev, dock.projectPath, (entry) =>
            withDockOpen(selectDockTerminal(entry, fileId), true),
          ),
        );
        focusProjectTerminal();
        return;
      }
      for (const tab of tabsRef.current) {
        for (const pane of tab.terminalPanes ?? []) {
          if (!pane.files.some((file) => file.id === fileId)) continue;
          const showing =
            activeTabIdRef.current === tab.id &&
            tab.focusedId === pane.id &&
            pane.activeFileId === fileId;
          if (showing) {
            setComposerFocused(true);
            setProjectTerminalFocused(false);
            return;
          }
          setActiveTabId(tab.id);
          setTabs((prev) =>
            prev.map((entry) => {
              if (entry.id !== tab.id) return entry;
              return withSurfacePanes(
                { ...entry, focusedId: pane.id },
                "terminal",
                (entry.terminalPanes ?? []).map((item) =>
                  item.id === pane.id
                    ? { ...item, activeFileId: fileId }
                    : item,
                ),
              );
            }),
          );
          setProjectTerminalFocused(false);
          setComposerFocused(false);
          return;
        }
      }
    },
    [
      activeTabIdRef,
      focusProjectTerminal,
      projectTerminalsRef,
      setActiveTabId,
      setComposerFocused,
      setProjectTerminalFocused,
      setProjectTerminals,
      setTabs,
      tabsRef,
    ],
  );
}
