import { useState } from "react";
import { parentPath, rebasePath } from "../../../shared/lib/paths";
import {
  loadExpanded,
  loadSelected,
  saveExpanded,
  saveSelected,
} from "../model/fileTree";

/** Expanded and selected paths for one explorer root, persisted per project. */
export function useFileTreeSelection(cwd: string) {
  const [expanded, setExpanded] = useState(() => loadExpanded(cwd));
  const [selectedPath, setSelectedPath] = useState(() => loadSelected(cwd));

  const toggle = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      saveExpanded(cwd, next);
      return next;
    });
  };

  const onSelect = (path: string) => {
    setSelectedPath(path);
    saveSelected(cwd, path);
  };

  const expandDirs = (dirs: string[]) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const dir of dirs) next.add(dir);
      saveExpanded(cwd, next);
      return next;
    });
  };

  const collapseAll = () => {
    const next = new Set([cwd]);
    saveExpanded(cwd, next);
    setExpanded(next);
  };

  const remapSelection = (from: string, to: string) => {
    setExpanded((prev) => {
      const next = new Set<string>();
      for (const path of prev) next.add(rebasePath(path, from, to));
      saveExpanded(cwd, next);
      return next;
    });
    setSelectedPath((prev) => {
      const next = prev ? rebasePath(prev, from, to) : prev;
      saveSelected(cwd, next);
      return next;
    });
  };

  /** Move selection to the parent after `path` was deleted. */
  const forgetSelection = (path: string) => {
    setSelectedPath((prev) => {
      if (!prev || prev === path || prev.startsWith(`${path}/`)) {
        const parent = parentPath(path);
        saveSelected(cwd, parent);
        return parent;
      }
      return prev;
    });
  };

  return {
    expanded,
    selectedPath,
    toggle,
    onSelect,
    expandDirs,
    collapseAll,
    remapSelection,
    forgetSelection,
  };
}
