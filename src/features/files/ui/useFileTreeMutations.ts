import { useRef, useState } from "react";
import {
  basename,
  clipboardFilePaths,
  copyPath,
  createPath,
  deletePath,
  movePath,
  renamePath,
} from "../../../platform/tauri/fs";
import { confirmAction } from "../../../shared/lib/dialogs";
import { useLocale } from "../../../shared/lib/locale";
import { parentPath, rebasePath } from "../../../shared/lib/paths";
import { wellFormedFileName } from "../model/fileName";
import {
  createParentOf,
  dirsTouchedByCreate,
  dirsTouchedByMove,
  forgetDir,
  refreshDir,
} from "../model/fileTree";
import { isDirAt } from "../model/fileTreeEntry";
import type { OpenFileFn } from "../../search/model/search";
import type { Clip } from "./fileTreeMenu";

type Creating = { id: number; parent: string; isDir: boolean };

type Options = {
  cwd: string;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  expandDirs: (dirs: string[]) => void;
  remapSelection: (from: string, to: string) => void;
  forgetSelection: (path: string) => void;
  bumpEpoch: () => void;
  onOpenFile: OpenFileFn;
  onFileMoved?: (from: string, to: string) => void;
  onFileDeleted?: (path: string) => void;
};

/** Create, rename, delete, paste, duplicate and external-copy operations. */
export function useFileTreeMutations({
  cwd,
  selectedPath,
  onSelect,
  expandDirs,
  remapSelection,
  forgetSelection,
  bumpEpoch,
  onOpenFile,
  onFileMoved,
  onFileDeleted,
}: Options) {
  const { t } = useLocale();
  const [creating, setCreating] = useState<Creating | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [clip, setClip] = useState<Clip | null>(null);
  const [opError, setOpError] = useState<string | null>(null);
  const creatingRef = useRef(creating);
  creatingRef.current = creating;

  const refreshTouched = async (touched: string[], forget: string[] = []) => {
    for (const path of forget) forgetDir(path);
    await Promise.all([...new Set(touched)].map((path) => refreshDir(path)));
    bumpEpoch();
  };

  const remapTreePaths = (from: string, to: string) => {
    remapSelection(from, to);
    setClip((cur) =>
      cur && (cur.path === from || cur.path.startsWith(`${from}/`))
        ? { ...cur, path: rebasePath(cur.path, from, to) }
        : cur,
    );
  };

  const startCreate = (
    isDir: boolean,
    atPath: string | null = selectedPath,
  ) => {
    const parent = createParentOf(cwd, atPath);
    setRenaming(null);
    expandDirs([cwd, parent]);
    setCreating({ id: Date.now(), parent, isDir });
  };

  const startRename = (path: string) => {
    if (path === cwd) return;
    setCreating(null);
    onSelect(path);
    setRenaming(path);
  };

  const onCreateCancel = (id: number) => {
    setCreating((cur) => (cur?.id === id ? null : cur));
  };

  const onCreateCommit = async (id: number, raw: string) => {
    const session = creatingRef.current;
    if (!session || session.id !== id) return;
    const asFolder = session.isDir || /[/\\]$/.test(raw);
    const fileName = wellFormedFileName(raw);
    const created = await createPath(session.parent, fileName, asFolder);
    const touched = dirsTouchedByCreate(session.parent, fileName);
    await refreshTouched(touched);
    setCreating((cur) => (cur?.id === id ? null : cur));
    expandDirs(touched);
    onSelect(created);
    if (!asFolder) onOpenFile(created, undefined, { exact: true });
  };

  const onRenameCancel = () => setRenaming(null);

  const onRenameCommit = async (path: string, raw: string) => {
    const fileName = wellFormedFileName(raw);
    if (!fileName || (fileName === basename(path) && !/[/\\]/.test(raw))) {
      setRenaming(null);
      return;
    }
    const next = await renamePath(path, fileName);
    const wasDir = isDirAt(cwd, path);
    const parent = parentPath(path);
    await refreshTouched(
      [...dirsTouchedByCreate(parent, fileName), parent],
      wasDir ? [path] : [],
    );
    setRenaming(null);
    expandDirs(dirsTouchedByCreate(parent, fileName));
    remapTreePaths(path, next);
    onFileMoved?.(path, next);
  };

  const removeEntry = async (path: string) => {
    if (path === cwd) return;
    const isDir = isDirAt(cwd, path);
    const label = basename(path);
    const ok = await confirmAction(
      isDir
        ? t("menu.file.confirm_delete_folder", { name: label })
        : t("menu.file.confirm_delete_file", { name: label }),
    );
    if (!ok) return;
    await deletePath(path);
    await refreshTouched([parentPath(path)], isDir ? [path] : []);
    forgetSelection(path);
    setClip((cur) =>
      cur && (cur.path === path || cur.path.startsWith(`${path}/`))
        ? null
        : cur,
    );
    onFileDeleted?.(path);
  };

  const copyExternalFiles = async (paths: string[], destParent: string) => {
    let created: string | null = null;
    try {
      for (const from of paths) created = await copyPath(from, destParent);
    } finally {
      if (created) {
        await refreshTouched([destParent]);
        expandDirs([destParent]);
        onSelect(created);
      }
    }
  };

  const pasteAt = async (targetPath: string) => {
    const destParent = createParentOf(cwd, targetPath);
    if (!clip) {
      await copyExternalFiles(await clipboardFilePaths(), destParent);
      return;
    }
    if (
      clip.isDir &&
      (destParent === clip.path || destParent.startsWith(`${clip.path}/`))
    ) {
      throw new Error(t("files.tree.paste_self"));
    }
    const from = clip.path;
    const mode = clip.mode;
    const isDir = clip.isDir;
    const created =
      mode === "cut"
        ? await movePath(from, destParent)
        : await copyPath(from, destParent);
    if (mode === "cut") {
      await refreshTouched(
        dirsTouchedByMove(from, created),
        isDir ? [from] : [],
      );
      remapTreePaths(from, created);
      onFileMoved?.(from, created);
      setClip(null);
    } else {
      await refreshTouched([destParent]);
    }
    expandDirs([destParent]);
    onSelect(created);
  };

  const duplicateAt = async (path: string) => {
    if (path === cwd) return;
    const destParent = parentPath(path);
    const created = await copyPath(path, destParent);
    await refreshTouched([destParent]);
    onSelect(created);
  };

  const run = async (work: () => Promise<void>) => {
    setOpError(null);
    try {
      await work();
    } catch (err: unknown) {
      setOpError(err instanceof Error ? err.message : String(err));
    }
  };

  const dropFiles = (paths: string[], targetPath: string) =>
    run(() => copyExternalFiles(paths, createParentOf(cwd, targetPath)));

  const cancelPending = () => {
    setCreating(null);
    setRenaming(null);
  };

  return {
    creating,
    renaming,
    clip,
    setClip,
    opError,
    startCreate,
    startRename,
    onCreateCancel,
    onCreateCommit,
    onRenameCancel,
    onRenameCommit,
    removeEntry,
    pasteAt,
    duplicateAt,
    run,
    dropFiles,
    cancelPending,
  };
}
