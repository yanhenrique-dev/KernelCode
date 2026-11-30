import {
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { basename, parentPath } from "../../../shared/lib/paths";
import type { OpenFileFn } from "../../search/model/search";
import { isDirAt } from "../model/fileTreeEntry";
import { copyText } from "./fileClipboard";
import { shortcutLetter, type Clip, type MenuTarget } from "./fileTreeMenu";

const TYPEAHEAD_RESET_MS = 700;

type Options = {
  cwd: string;
  rootRef: RefObject<HTMLDivElement | null>;
  expanded: Set<string>;
  selectedPath: string | null;
  onSelect: (path: string) => void;
  onToggle: (path: string) => void;
  onOpenFile: OpenFileFn;
  openMenu: (target: MenuTarget, x: number, y: number) => void;
  clip: Clip | null;
  setClip: (clip: Clip | null) => void;
  pasteAt: (path: string) => Promise<void>;
  removeEntry: (path: string) => Promise<void>;
  startRename: (path: string) => void;
  run: (work: () => Promise<void>) => Promise<void>;
};

function visibleRows(root: HTMLElement | null): HTMLElement[] {
  return Array.from(
    root?.querySelectorAll<HTMLElement>(
      "[data-explorer-root], [role='treeitem']",
    ) ?? [],
  );
}

/** Find a rendered row by its `title`, the path identity the tree exposes. */
export function findRow(
  root: HTMLElement | null,
  path: string,
): HTMLElement | undefined {
  return visibleRows(root).find((row) => row.title === path);
}

/** VS Code-style tree navigation and file shortcuts. */
export function useFileTreeKeyboard({
  cwd,
  rootRef,
  expanded,
  selectedPath,
  onSelect,
  onToggle,
  onOpenFile,
  openMenu,
  clip,
  setClip,
  pasteAt,
  removeEntry,
  startRename,
  run,
}: Options) {
  const rootOpen = expanded.has(cwd);
  const typeahead = useRef({ text: "", at: 0 });

  const focusRow = (row: HTMLElement | undefined) => {
    if (!row) return;
    onSelect(row.title);
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: "nearest" });
  };

  // Rows are read from the DOM so the order always matches what's rendered
  // (folders first, excluded files hidden).
  const onNavigationKey = (
    e: ReactKeyboardEvent<HTMLDivElement>,
    path: string,
    isDir: boolean,
  ): boolean => {
    if (e.altKey || e.ctrlKey || e.metaKey) {
      return false;
    }
    const rows = visibleRows(rootRef.current);
    const index = rows.findIndex((row) => row.title === path);
    const open = path === cwd ? rootOpen : expanded.has(path);
    const pageSize = () => {
      const scroller = rootRef.current?.querySelector(".overflow-y-auto");
      const rowHeight = rows[rows.length - 1]?.offsetHeight || 30;
      return Math.max(
        1,
        Math.floor((scroller?.clientHeight ?? 0) / rowHeight) - 1,
      );
    };
    const step = (delta: number) =>
      focusRow(
        rows[
          index < 0
            ? delta > 0
              ? 0
              : rows.length - 1
            : Math.min(rows.length - 1, Math.max(0, index + delta))
        ],
      );
    const activate = (keepFocus: boolean) => {
      if (isDir) {
        onToggle(path);
        return;
      }
      onOpenFile(path, undefined, { exact: true });
      if (keepFocus) {
        const row = rows[index];
        requestAnimationFrame(() => row?.focus({ preventScroll: true }));
      }
    };

    switch (e.key) {
      case "ArrowDown":
        step(1);
        return true;
      case "ArrowUp":
        step(-1);
        return true;
      case "PageDown":
        step(pageSize());
        return true;
      case "PageUp":
        step(-pageSize());
        return true;
      case "Home":
        focusRow(rows[0]);
        return true;
      case "End":
        focusRow(rows[rows.length - 1]);
        return true;
      case "ArrowRight":
        if (!isDir) return true;
        if (!open) onToggle(path);
        else if (rows[index + 1] && parentPath(rows[index + 1].title) === path)
          focusRow(rows[index + 1]);
        return true;
      case "ArrowLeft":
        if (isDir && open) onToggle(path);
        else if (path !== cwd)
          focusRow(rows.find((row) => row.title === parentPath(path)));
        return true;
      case "Enter":
        activate(false);
        return true;
      case " ":
        activate(true);
        return true;
    }

    // Type a name prefix to jump to the next matching row.
    if (e.metaKey || e.key.length !== 1 || e.key === " ") return false;
    const now = performance.now();
    const buffer = typeahead.current;
    buffer.text = now - buffer.at > TYPEAHEAD_RESET_MS ? e.key : buffer.text + e.key;
    buffer.at = now;
    // Repeating one letter cycles through its matches instead of narrowing.
    const lower = buffer.text.toLowerCase();
    const cycling = [...lower].every((ch) => ch === lower[0]);
    const needle = cycling ? lower[0] : lower;
    const start = cycling ? index + 1 : Math.max(index, 0);
    const ordered = [...rows.slice(start), ...rows.slice(0, start)];
    const match = ordered.find(
      (row) =>
        row.title !== cwd &&
        basename(row.title).toLowerCase().startsWith(needle),
    );
    if (match) focusRow(match);
    return true;
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("input")) return;
    if (
      (e.target as HTMLElement).closest("button") &&
      !(e.target as HTMLElement).closest(
        "[role='treeitem'], [data-explorer-root]",
      )
    ) {
      return;
    }
    const path = selectedPath ?? cwd;
    const isRoot = path === cwd;
    const isDir = isDirAt(cwd, path);
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      const row = findRow(rootRef.current, path) ?? findRow(rootRef.current, cwd);
      const rect = row?.getBoundingClientRect();
      openMenu(
        { path, isDir, isRoot },
        rect?.left ?? 8,
        rect?.bottom ?? 8,
      );
      return;
    }
    if (onNavigationKey(e, path, isDir)) {
      e.preventDefault();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const key = shortcutLetter(e);
    if (mod && !e.altKey && e.shiftKey && key === "c") {
      e.preventDefault();
      void copyText(path);
      return;
    }
    if (mod && !e.altKey && !e.shiftKey && key === "c") {
      if (isRoot) return;
      e.preventDefault();
      setClip({ mode: "copy", path, isDir });
      return;
    }
    if (mod && !e.altKey && !e.shiftKey && key === "x") {
      if (isRoot) return;
      e.preventDefault();
      setClip({ mode: "cut", path, isDir });
      return;
    }
    if (mod && !e.altKey && !e.shiftKey && key === "v") {
      e.preventDefault();
      void run(() => pasteAt(path));
      return;
    }
    if (e.key === "F2") {
      e.preventDefault();
      startRename(path);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      void run(() => removeEntry(path));
      return;
    }
    if (e.key === "Escape" && clip?.mode === "cut") {
      e.preventDefault();
      setClip(null);
    }
  };

  return { onKeyDown };
}
