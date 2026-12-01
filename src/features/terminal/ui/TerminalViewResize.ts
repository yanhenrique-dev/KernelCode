import type { Terminal } from "@xterm/xterm";
import {
  applyTerminalChrome,
  fitTerminal,
  resetGridStretch,
  type TerminalFitMode,
} from "../model/terminalLayout";

export type TerminalSizer = {
  applySize: () => void;
  dispose: () => void;
};

type SizerOptions = {
  term: Terminal;
  host: HTMLElement;
  outer: HTMLElement;
  isClosed: () => boolean;
  isSpawned: () => boolean;
  resize: (cols: number, rows: number) => Promise<void>;
};

/**
 * Keeps the xterm grid and the PTY size in sync with the host element, and
 * toggles the alternate-screen chrome used by TUI programs.
 */
export function attachTerminalResize({
  term,
  host,
  outer,
  isClosed,
  isSpawned,
  resize,
}: SizerOptions): TerminalSizer {
  let lastCols = 0;
  let lastRows = 0;
  let raf = 0;
  let tuiMode = false;

  const fitMode = (): TerminalFitMode =>
    term.buffer.active.type === "alternate" ? "tui" : "shell";

  const schedule = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      applySize();
    });
  };

  const syncAltScreenMode = () => {
    const next = fitMode() === "tui";
    if (next === tuiMode) return;
    tuiMode = next;
    applyTerminalChrome(term, outer, next);
    if (!next) resetGridStretch(term);
    lastCols = 0;
    lastRows = 0;
    schedule();
  };

  const applySize = () => {
    if (isClosed()) return;
    const next = fitTerminal(term, host, fitMode());
    if (!next) return;
    const { cols, rows } = next;
    if (cols === lastCols && rows === lastRows) return;
    lastCols = cols;
    lastRows = rows;
    void resize(cols, rows).catch(() => {
      lastCols = 0;
      lastRows = 0;
    });
  };

  const renderSub = term.onRender(() => {
    if (!isSpawned()) applySize();
  });
  const bufferSub = term.buffer.onBufferChange(syncAltScreenMode);
  syncAltScreenMode();
  const frame = requestAnimationFrame(applySize);
  const observer = new ResizeObserver(schedule);
  observer.observe(host);

  return {
    applySize,
    dispose: () => {
      cancelAnimationFrame(frame);
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
      outer.classList.remove("kernelcode-terminal--alt-screen");
      renderSub.dispose();
      bufferSub.dispose();
    },
  };
}
