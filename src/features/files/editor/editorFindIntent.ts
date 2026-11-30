import { keybindingPressed } from "../../settings/model/settings";
import { handleFilePreviewFindKey } from "../ui/FilePreviewSearch";

export type EditorFindAction =
  "find" | "replace" | "next" | "previous" | "close";

/**
 * What the global key handler should do with an editor-find shortcut.
 *
 * - `handled`: the file preview already consumed the event.
 * - `noop`: consume the browser's default find, but do not open an editor panel.
 * - an action: load the CodeMirror search module and run it.
 */
export type EditorFindIntent = "handled" | "noop" | EditorFindAction;

function isHidden(node: Element): boolean {
  if (node.closest(".hidden, .invisible, [hidden], [aria-hidden='true']")) {
    return true;
  }
  return (
    typeof (node as HTMLElement).checkVisibility === "function" &&
    !(node as HTMLElement).checkVisibility()
  );
}

/** Mirrors the DOM check in editorSearch without importing CodeMirror. */
function hasVisibleEditor(): boolean {
  const active = document.activeElement;
  if (active instanceof Element) {
    const focused = active.closest(".cm-editor");
    if (focused instanceof HTMLElement && !isHidden(focused)) return true;
  }
  for (const node of document.querySelectorAll(".cm-editor")) {
    if (node instanceof HTMLElement && !isHidden(node)) return true;
  }
  return false;
}

function searchPanelVisible(): boolean {
  for (const node of document.querySelectorAll(".cm-search, .cm-find")) {
    if (node instanceof HTMLElement && !isHidden(node)) return true;
  }
  return false;
}

/**
 * Classify an editor-find shortcut without pulling CodeMirror into the app's
 * startup graph. The heavy module is imported only when an action is needed.
 */
export function editorFindIntent(
  event: KeyboardEvent,
): EditorFindIntent | null {
  if (event.isComposing) return null;

  const target = event.target instanceof Element ? event.target : null;
  if (
    target?.closest(
      "[data-file-picker], [data-model-picker], [data-branch-picker], [data-skill-picker], [data-mention-picker]",
    )
  ) {
    return null;
  }

  if (handleFilePreviewFindKey(event)) return "handled";

  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  const defaultReplace = mod && event.altKey && !event.shiftKey && key === "f";
  const defaultFind = mod && !event.altKey && !event.shiftKey && key === "f";

  if (
    (defaultReplace && !keybindingPressed("Editor: Replace", event, true)) ||
    (defaultFind && !keybindingPressed("Editor: Find", event, true))
  ) {
    return "noop";
  }

  if (keybindingPressed("Editor: Replace", event, defaultReplace)) {
    return hasVisibleEditor() ? "replace" : null;
  }

  if (keybindingPressed("Editor: Find", event, defaultFind)) {
    return hasVisibleEditor() ? "find" : null;
  }

  if (event.key === "F3" || (mod && !event.altKey && key === "g")) {
    if (!hasVisibleEditor()) return null;
    return event.shiftKey ? "previous" : "next";
  }

  if (event.key === "Escape") {
    return searchPanelVisible() ? "close" : null;
  }

  return null;
}
