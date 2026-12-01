import type { Terminal } from "@xterm/xterm";

/** Copy selection / paste plain text through the xterm paste path. */
export function attachTerminalClipboard(
  term: Terminal,
  host: HTMLElement,
): () => void {
  const onCopy = (event: ClipboardEvent) => {
    const text = term.getSelection();
    if (!text) return;
    event.clipboardData?.setData("text/plain", text);
    event.preventDefault();
  };
  const onPaste = (event: ClipboardEvent) => {
    const text = event.clipboardData?.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    term.paste(text);
  };
  host.addEventListener("copy", onCopy);
  host.addEventListener("paste", onPaste);
  return () => {
    host.removeEventListener("copy", onCopy);
    host.removeEventListener("paste", onPaste);
  };
}

/**
 * Ctrl/Cmd+C copies when there is a selection and otherwise reaches the shell;
 * Ctrl/Cmd+V always goes through the paste listener above.
 */
export function attachTerminalKeyHandler(term: Terminal): void {
  term.attachCustomKeyEventHandler((event) => {
    const mod = event.metaKey || event.ctrlKey;
    if (!mod || event.altKey) return true;
    const key = event.key.toLowerCase();
    if (key === "c") {
      if (term.hasSelection()) return false;
      if (event.metaKey && !event.ctrlKey) return false;
      return true;
    }
    if (key === "v") return false;
    return true;
  });
}

/** Wheel scrolling stays with the shell buffer; TUI apps get mouse events. */
export function attachTerminalWheelHandler(term: Terminal): void {
  term.attachCustomWheelEventHandler(() => {
    if (term.element?.classList.contains("enable-mouse-events")) return true;
    return term.buffer.active.type !== "alternate";
  });
}
