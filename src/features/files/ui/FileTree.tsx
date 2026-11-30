import { memo, useRef, useSyncExternalStore } from "react";
import {
  loadShowExcludedFiles,
  subscribeShowExcludedFiles,
} from "../../settings/model/appearance";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useLocale } from "../../../shared/lib/locale";
import { basename } from "../../../shared/lib/paths";
import type { OpenFileFn } from "../../search/model/search";
import type { GitStatusMap } from "../../source-control/hooks/useGitFileStatuses";
import { ExplorerMenu } from "./ExplorerMenu";
import { TreeChildren, TreeCtx } from "./FileTreeRows";
import { FileTreeHeader } from "./FileTreeHeader";
import { explorerItems } from "./fileTreeMenu";
import { useFileDrag } from "./useFileDrag";
import { useFileTreeKeyboard, findRow } from "./useFileTreeKeyboard";
import { useFileTreeMenu } from "./useFileTreeMenu";
import { useFileTreeMutations } from "./useFileTreeMutations";
import { useFileTreeSelection } from "./useFileTreeSelection";
import { useFileTreeWatcher } from "./useFileTreeWatcher";

export { NameRow } from "./FileTreeRows";

type Props = {
  cwd: string;
  compactHeader?: boolean;
  /** Display identity for the root when it differs from the physical folder. */
  rootLabel?: string;
  onOpenFile: OpenFileFn;
  onOpenTerminal?: (cwd: string) => void;
  onFileMoved?: (from: string, to: string) => void;
  onFileDeleted?: (path: string) => void;
  onSearch?: () => void;
  gitStatuses?: GitStatusMap;
};

// Chat updates rerender the sidebar even when Files is hidden. Keep its tree
// intact unless file-tree props, local state, or subscriptions actually change.
export const FileTree = memo(function FileTree({
  cwd,
  compactHeader = false,
  rootLabel,
  onOpenFile,
  onOpenTerminal,
  onFileMoved,
  onFileDeleted,
  onSearch,
  gitStatuses,
}: Props) {
  const { t } = useLocale();
  const rootRef = useRef<HTMLDivElement>(null);
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const dropFilesRef = useRef<
    ((paths: string[], targetPath: string) => void) | null
  >(null);
  const showExcludedFiles = useSyncExternalStore(
    subscribeShowExcludedFiles,
    loadShowExcludedFiles,
    loadShowExcludedFiles,
  );

  const selection = useFileTreeSelection(cwd);
  const watcher = useFileTreeWatcher({
    cwd,
    expanded: selection.expanded,
    rootRef,
    dropFilesRef,
  });
  const mutations = useFileTreeMutations({
    cwd,
    selectedPath: selection.selectedPath,
    onSelect: selection.onSelect,
    expandDirs: selection.expandDirs,
    remapSelection: selection.remapSelection,
    forgetSelection: selection.forgetSelection,
    bumpEpoch: watcher.bumpEpoch,
    onOpenFile,
    onFileMoved,
    onFileDeleted,
  });
  dropFilesRef.current = mutations.dropFiles;
  const drag = useFileDrag({ onSelect: selection.onSelect });
  const name = rootLabel?.trim() || basename(cwd);
  const rootOpen = selection.expanded.has(cwd);

  const treeMenu = useFileTreeMenu({
    cwd,
    rootRef,
    rowFor: (path) => findRow(rootRef.current, path),
    onSelect: selection.onSelect,
    clearPending: mutations.cancelPending,
    actions: {
      cwd,
      startCreate: mutations.startCreate,
      startRename: mutations.startRename,
      setClip: mutations.setClip,
      pasteAt: mutations.pasteAt,
      duplicateAt: mutations.duplicateAt,
      removeEntry: mutations.removeEntry,
      run: mutations.run,
      onOpenTerminal,
    },
  });

  // F2 may arrive while the menu is open; menu-driven rename already closed it.
  const startRename = (path: string) => {
    if (path === cwd) return;
    treeMenu.dismissMenu();
    mutations.startRename(path);
  };

  const keyboard = useFileTreeKeyboard({
    cwd,
    rootRef,
    expanded: selection.expanded,
    selectedPath: selection.selectedPath,
    onSelect: selection.onSelect,
    onToggle: selection.toggle,
    onOpenFile,
    openMenu: treeMenu.openMenu,
    clip: mutations.clip,
    setClip: mutations.setClip,
    pasteAt: mutations.pasteAt,
    removeEntry: mutations.removeEntry,
    startRename,
    run: mutations.run,
  });

  return (
    <TreeCtx.Provider
      value={{
        expanded: selection.expanded,
        selectedPath: selection.selectedPath,
        creating: mutations.creating,
        renaming: mutations.renaming,
        cutPath:
          mutations.clip?.mode === "cut" ? mutations.clip.path : null,
        dragOverPath: watcher.dragOverPath,
        epoch: watcher.epoch,
        showExcludedFiles,
        gitStatuses,
        onToggle: selection.toggle,
        onSelect: selection.onSelect,
        onFilePointerDown: drag.onFilePointerDown,
        consumeFileClick: drag.consumeFileClick,
        onOpenFile,
        onCreateCommit: mutations.onCreateCommit,
        onCreateCancel: mutations.onCreateCancel,
        onRenameCommit: mutations.onRenameCommit,
        onRenameCancel: mutations.onRenameCancel,
        onItemContextMenu: treeMenu.onItemContextMenu,
      }}
    >
      <div
        ref={rootRef}
        tabIndex={-1}
        className="flex h-full min-h-0 flex-col outline-none"
        onKeyDown={keyboard.onKeyDown}
        onContextMenu={treeMenu.onBackgroundMenu}
      >
        <FileTreeHeader
          compact={compactHeader}
          cwd={cwd}
          name={name}
          rootOpen={rootOpen}
          dragOverPath={watcher.dragOverPath}
          onNewFile={() => mutations.startCreate(false)}
          onNewFolder={() => mutations.startCreate(true)}
          onCollapseAll={() => {
            mutations.cancelPending();
            selection.collapseAll();
          }}
          onSearch={onSearch}
          onRootClick={() => {
            selection.onSelect(cwd);
            selection.toggle(cwd);
          }}
          onRootMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            treeMenu.openMenu(
              { path: cwd, isDir: true, isRoot: true },
              e.clientX,
              e.clientY,
            );
          }}
        />
        <div
          ref={lockOverscroll}
          className="min-h-0 flex-1 overflow-y-auto overscroll-none"
        >
          {mutations.opError ? (
            <p
              role="alert"
              className="px-3 py-1 text-[12px] leading-4 text-red-400"
            >
              {mutations.opError}
            </p>
          ) : null}
          {rootOpen ? (
            <div role="tree" aria-label={t("files.tree.aria", { name })}>
              <TreeChildren
                parent={cwd}
                depth={0}
                entries={watcher.children}
                loading={watcher.children === null && !watcher.error}
                error={watcher.error}
              />
            </div>
          ) : null}
        </div>
      </div>
      {treeMenu.menu ? (
        <ExplorerMenu
          x={treeMenu.menu.x}
          y={treeMenu.menu.y}
          items={explorerItems(
            treeMenu.menu.target,
            mutations.clip,
            !!onOpenTerminal,
            t,
          )}
          onPick={treeMenu.pick}
          onClose={treeMenu.closeMenu}
        />
      ) : null}
    </TreeCtx.Provider>
  );
});
