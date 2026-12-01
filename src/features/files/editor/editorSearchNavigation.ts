import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  searchPanelOpen,
} from "@codemirror/search";
import type { SelectionRange } from "@codemirror/state";
import { EditorView, type KeyBinding } from "@codemirror/view";
import { openFindInActiveFilePreview } from "../ui/FilePreviewSearch";
import type { EditorFindAction } from "./editorFindIntent";
import type { FindPanel } from "./editorSearchPanel";

const MATCH_CAP = 999;
const panels = new WeakMap<EditorView, FindPanel>();

export function registerFindPanel(view: EditorView, panel: FindPanel) {
  panels.set(view, panel);
}

export function unregisterFindPanel(view: EditorView) {
  panels.delete(view);
}

export function openReplacePanel(view: EditorView): boolean {
  openSearchPanel(view);
  panels.get(view)?.setReplaceVisible(true, true);
  return true;
}

export type SearchMatchRange = { from: number; to: number };

export function matchIndexAtSelection(
  matches: SearchMatchRange[],
  selection: { from: number; to: number },
): number {
  let low = 0;
  let high = matches.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const match = matches[middle];
    if (match.from < selection.from || (match.from === selection.from && match.to < selection.to)) {
      low = middle + 1;
    } else if (
      match.from > selection.from ||
      (match.from === selection.from && match.to > selection.to)
    ) {
      high = middle - 1;
    } else {
      return middle + 1;
    }
  }
  return 0;
}

export function runEditorFindAction(action: EditorFindAction): boolean {
  const view = editorViewForFind();
  if (!view) return false;

  switch (action) {
    case "find":
      openSearchPanel(view);
      return true;
    case "replace":
      return openReplacePanel(view);
    case "next":
      return findNext(view);
    case "previous":
      return findPrevious(view);
    case "close":
      if (!searchPanelOpen(view.state)) return false;
      closeSearchPanel(view);
      return true;
  }
}

function isUsableEditorElement(node: Element): boolean {
  if (!(node instanceof HTMLElement)) return false;
  return !isHiddenEditorHost(node);
}

export function isHiddenEditorHost(node: {
  closest: (selector: string) => unknown;
  checkVisibility?: () => boolean;
}): boolean {
  if (node.closest(".hidden, .invisible, [hidden], [aria-hidden='true']")) {
    return true;
  }
  if (typeof node.checkVisibility === "function" && !node.checkVisibility()) {
    return true;
  }
  return false;
}

function editorElementForFind(): HTMLElement | null {
  const focused = focusedEditorElement();
  if (focused && isUsableEditorElement(focused)) return focused;
  for (const node of document.querySelectorAll(".cm-editor")) {
    if (node instanceof HTMLElement && isUsableEditorElement(node)) return node;
  }
  return null;
}

function focusedEditorElement(): HTMLElement | null {
  const active = document.activeElement;
  if (active instanceof Element) {
    const fromActive = active.closest(".cm-editor");
    if (fromActive instanceof HTMLElement) return fromActive;
  }
  const focused = document.querySelector(".cm-editor.cm-focused");
  return focused instanceof HTMLElement ? focused : null;
}

function editorViewForFind(): EditorView | null {
  const el = editorElementForFind();
  return el ? EditorView.findFromDOM(el) : null;
}

export function openFindInActiveEditor(): boolean {
  if (openFindInActiveFilePreview()) return true;
  const view = editorViewForFind();
  if (!view) return false;
  openSearchPanel(view);
  return true;
}

export function findKeymap(): KeyBinding[] {
  return [
    {
      key: "Mod-f",
      run: openSearchPanel,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "Mod-Alt-f",
      run: openReplacePanel,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "F3",
      run: findNext,
      shift: findPrevious,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "Mod-g",
      run: findNext,
      shift: findPrevious,
      scope: "editor search-panel",
      preventDefault: true,
    },
    {
      key: "Escape",
      run: closeSearchPanel,
      scope: "editor search-panel",
    },
  ];
}

export function countMatches(view: EditorView): {
  matches: SearchMatchRange[];
  capped: boolean;
} {
  const query = getSearchQuery(view.state);
  if (!query.valid) return { matches: [], capped: false };
  const cursor = query.getCursor(view.state);
  const matches: SearchMatchRange[] = [];
  for (let match = nextMatch(cursor); match; match = nextMatch(cursor)) {
    matches.push({ from: match.from, to: match.to });
    if (matches.length >= MATCH_CAP) return { matches, capped: true };
  }
  return { matches, capped: false };
}

export function nextMatch(
  cursor: Iterator<{ from: number; to: number }>,
): { from: number; to: number } | null {
  const result = cursor.next();
  return result.done ? null : result.value;
}

export function scrollToSearchMatch(range: SelectionRange, view: EditorView) {
  const coords = view.coordsAtPos(range.from);
  const scroller = view.scrollDOM;
  if (coords) {
    const rect = scroller.getBoundingClientRect();
    if (coords.top >= rect.top && coords.bottom <= rect.bottom) {
      return EditorView.scrollIntoView(range, { y: "nearest", yMargin: 24 });
    }
  }
  return EditorView.scrollIntoView(range, { y: "center" });
}
