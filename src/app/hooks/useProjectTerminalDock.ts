import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import {
  addTerminalToDock,
  closeTerminalInDock,
  createProjectTerminal,
  findProjectTerminal,
  mapProjectTerminal,
  nextDockTerminalTitle,
  reorderDockTerminals,
  selectDockTerminal,
  withDockOpen,
  withDockSide,
  withDockSize,
  type DockSide,
  type ProjectTerminalDock as ProjectTerminal,
} from "../../features/projects/model/projectTerminal";
import {
  confirmCloseTerminal,
  confirmCloseTerminals,
} from "../../features/terminal/model/terminalClose";
import { isLocalProject } from "../../features/projects/model/recents";
import { newTerminalFile } from "../../features/workspace/model/layout";
import { orderByIds } from "../../shared/lib/reorder";

type Options = {
  projectCwd: string;
  projectCwdRef: RefObject<string>;
  projectTerminalsRef: RefObject<ProjectTerminal[]>;
  setProjectTerminals: Dispatch<SetStateAction<ProjectTerminal[]>>;
  setProjectTerminalFocused: Dispatch<SetStateAction<boolean>>;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  lastDockSideRef: RefObject<DockSide | null>;
  terminalCwd: string;
  setLastDockSide: (side: DockSide) => void;
  leaveCoveringMono: () => void;
};

/** Opening, sizing, selecting and closing a project's terminal dock. */
export function useProjectTerminalDock({
  projectCwd,
  projectCwdRef,
  projectTerminalsRef,
  setProjectTerminals,
  setProjectTerminalFocused,
  setComposerFocused,
  lastDockSideRef,
  terminalCwd,
  setLastDockSide,
  leaveCoveringMono,
}: Options) {
  const focusProjectTerminal = useCallback(() => {
    setProjectTerminalFocused(true);
    setComposerFocused(false);
  }, [setComposerFocused, setProjectTerminalFocused]);

  const openProjectTerminal = useCallback(
    (cwd: string) => {
      const workdir = cwd || projectCwdRef.current;
      const projectPath = projectCwdRef.current;
      if (!isLocalProject(projectPath)) return false;
      setProjectTerminals((prev) => {
        const existing = findProjectTerminal(prev, projectPath);
        const file = newTerminalFile(
          workdir,
          existing ? nextDockTerminalTitle(existing, workdir) : undefined,
          projectPath,
        );
        if (!existing) {
          return [
            ...prev,
            createProjectTerminal(
              projectPath,
              file,
              lastDockSideRef.current ?? "bottom",
            ),
          ];
        }
        return mapProjectTerminal(prev, projectPath, (dock) =>
          addTerminalToDock(dock, file),
        );
      });
      focusProjectTerminal();
      return true;
    },
    [
      focusProjectTerminal,
      lastDockSideRef,
      projectCwdRef,
      setProjectTerminals,
    ],
  );

  const onToggleProjectTerminal = useCallback(() => {
    if (!isLocalProject(projectCwd)) return;
    leaveCoveringMono();
    const dock = findProjectTerminal(projectTerminalsRef.current, projectCwd);
    if (!dock) {
      openProjectTerminal(terminalCwd);
      return;
    }
    const nextOpen = !dock.open;
    setProjectTerminals((prev) =>
      mapProjectTerminal(prev, projectCwd, (entry) =>
        withDockOpen(entry, nextOpen),
      ),
    );
    if (nextOpen) focusProjectTerminal();
    else setProjectTerminalFocused(false);
  }, [
    focusProjectTerminal,
    leaveCoveringMono,
    openProjectTerminal,
    projectCwd,
    projectTerminalsRef,
    setProjectTerminalFocused,
    setProjectTerminals,
    terminalCwd,
  ]);

  const onHideProjectTerminal = useCallback(() => {
    setProjectTerminals((prev) =>
      mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
        withDockOpen(dock, false),
      ),
    );
    setProjectTerminalFocused(false);
  }, [projectCwdRef, setProjectTerminalFocused, setProjectTerminals]);

  const onProjectTerminalSide = useCallback(
    (side: DockSide) => {
      setLastDockSide(side);
      setProjectTerminals((prev) =>
        mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
          withDockSide(dock, side, {
            width: window.innerWidth,
            height: window.innerHeight,
          }),
        ),
      );
    },
    [projectCwdRef, setLastDockSide, setProjectTerminals],
  );

  const onProjectTerminalSize = useCallback(
    (size: number) => {
      setProjectTerminals((prev) =>
        mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
          withDockSize(dock, size, {
            width: window.innerWidth,
            height: window.innerHeight,
          }),
        ),
      );
    },
    [projectCwdRef, setProjectTerminals],
  );

  const onSelectProjectTerminal = useCallback(
    (fileId: string) => {
      setProjectTerminals((prev) =>
        mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
          selectDockTerminal(dock, fileId),
        ),
      );
      focusProjectTerminal();
    },
    [focusProjectTerminal, projectCwdRef, setProjectTerminals],
  );

  const onReorderProjectTerminals = useCallback(
    (ids: string[]) => {
      setProjectTerminals((prev) =>
        mapProjectTerminal(prev, projectCwdRef.current, (dock) =>
          reorderDockTerminals(dock, orderByIds(dock.pane.files, ids)),
        ),
      );
    },
    [projectCwdRef, setProjectTerminals],
  );

  const onCloseProjectTerminal = useCallback(
    (fileId: string) => {
      const dock = findProjectTerminal(
        projectTerminalsRef.current,
        projectCwdRef.current,
      );
      const file = dock?.pane.files.find((entry) => entry.id === fileId);
      if (!file) return;
      const finishClose = () => {
        setProjectTerminals((prev) =>
          mapProjectTerminal(prev, projectCwdRef.current, (entry) =>
            closeTerminalInDock(entry, fileId),
          ),
        );
      };
      void confirmCloseTerminal(file).then((ok) => ok && finishClose());
    },
    [projectCwdRef, projectTerminalsRef, setProjectTerminals],
  );

  const onCloseOtherProjectTerminals = useCallback(
    (fileId: string) => {
      const projectPath = projectCwdRef.current;
      const dock = findProjectTerminal(
        projectTerminalsRef.current,
        projectPath,
      );
      if (!dock?.pane.files.some((file) => file.id === fileId)) return;
      const closingFiles = dock.pane.files.filter((file) => file.id !== fileId);
      if (closingFiles.length === 0) return;
      const closingIds = new Set(closingFiles.map((file) => file.id));

      const finishClose = () => {
        setProjectTerminals((prev) =>
          mapProjectTerminal(prev, projectPath, (entry) => {
            if (!entry.pane.files.some((file) => file.id === fileId)) {
              return entry;
            }
            const files = entry.pane.files.filter(
              (file) => !closingIds.has(file.id),
            );
            return {
              ...entry,
              pane: { ...entry.pane, files, activeFileId: fileId },
            };
          }),
        );
      };

      void confirmCloseTerminals(closingFiles).then(
        (ok) => ok && finishClose(),
      );
    },
    [projectCwdRef, projectTerminalsRef, setProjectTerminals],
  );

  return {
    focusProjectTerminal,
    openProjectTerminal,
    onToggleProjectTerminal,
    onHideProjectTerminal,
    onProjectTerminalSide,
    onProjectTerminalSize,
    onSelectProjectTerminal,
    onReorderProjectTerminals,
    onCloseProjectTerminal,
    onCloseOtherProjectTerminals,
  };
}
