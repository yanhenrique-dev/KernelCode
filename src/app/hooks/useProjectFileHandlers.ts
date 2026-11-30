import { useCallback, type Dispatch, type SetStateAction } from "react";
import { invalidateProjectFiles } from "../../features/files/model/fileIndex";
import {
  dropOpenFiles,
  isFilesystemTab,
  type FilePaneTab,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { isEqualOrInside, rebasePath } from "../../shared/lib/paths";

type Options = {
  tabsRef: { current: WorkspaceTab[] };
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setDirtyFiles: Dispatch<SetStateAction<Set<string>>>;
};

/** Keep open file tabs consistent when a project file moves or disappears. */
export function useProjectFileHandlers({
  tabsRef,
  setTabs,
  setDirtyFiles,
}: Options) {
  const onFileMoved = useCallback(
    (from: string, to: string) => {
      invalidateProjectFiles();
      const moveFile = (file: FilePaneTab): FilePaneTab =>
        isFilesystemTab(file)
          ? {
              ...file,
              path: rebasePath(file.path, from, to),
              // The tab's cwd drives sidebar/git/diff resolution. Rewriting only
              // the path left an open file pointing at the directory it was
              // moved out of.
              cwd: rebasePath(file.cwd, from, to),
              ...(file.projectCwd
                ? { projectCwd: rebasePath(file.projectCwd, from, to) }
                : {}),
            }
          : file;
      setTabs((prev) =>
        prev.map((tab) => ({
          ...tab,
          editorPanes: tab.editorPanes.map((pane) => ({
            ...pane,
            files: pane.files.map(moveFile),
          })),
          terminalPanes: (tab.terminalPanes ?? []).map((pane) => ({
            ...pane,
            files: pane.files.map(moveFile),
          })),
        })),
      );
    },
    [setTabs],
  );

  const onFileDeleted = useCallback(
    (path: string) => {
      invalidateProjectFiles();
      const dropped = new Set<string>();
      for (const tab of tabsRef.current) {
        for (const pane of tab.editorPanes) {
          for (const file of pane.files) {
            if (isFilesystemTab(file) && isEqualOrInside(file.path, path)) {
              dropped.add(file.id);
            }
          }
        }
      }
      setTabs((prev) =>
        prev.map((tab) =>
          dropOpenFiles(tab, (filePath) => isEqualOrInside(filePath, path)),
        ),
      );
      if (dropped.size === 0) return;
      setDirtyFiles((prev) => {
        const next = new Set(prev);
        for (const id of dropped) next.delete(id);
        return next;
      });
    },
    [setDirtyFiles, setTabs, tabsRef],
  );

  return { onFileMoved, onFileDeleted };
}
