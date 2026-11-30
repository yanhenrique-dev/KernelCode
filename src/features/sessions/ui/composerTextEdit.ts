/**
 * Replace part of the composer without throwing away the textarea's native
 * undo history. Assigning `el.value` clears that history in WebKit, so a
 * slash command, mention or mode toggle used to make Ctrl+Z do nothing.
 */
export type ComposerTextReplacement = {
  start?: number;
  end?: number;
  caret?: number;
};

export function replaceComposerText(
  el: HTMLTextAreaElement,
  next: string,
  { start = 0, end = el.value.length, caret }: ComposerTextReplacement = {},
): void {
  if (start === end && next === "") return;
  const targetCaret = caret ?? start + next.length;
  el.focus({ preventScroll: true });
  el.setSelectionRange(start, end);
  let applied: boolean;
  try {
    applied =
      next === "" && start !== end
        ? document.execCommand("delete")
        : document.execCommand("insertText", false, next);
  } catch {
    applied = false;
  }
  if (!applied) {
    el.setRangeText(next, start, end, "end");
    // A raw input event is what React listens for.
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  el.setSelectionRange(targetCaret, targetCaret);
}
