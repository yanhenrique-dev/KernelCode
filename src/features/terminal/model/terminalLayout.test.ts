// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { Terminal } from "@xterm/xterm";
import {
  applyTerminalChrome,
  fitTerminal,
  resetGridStretch,
  stretchGridToHost,
  terminalScrollbarWidth,
} from "./terminalLayout";

function host(width: number, height: number): HTMLElement {
  const element = document.createElement("div");
  Object.defineProperty(element, "clientWidth", { value: width });
  Object.defineProperty(element, "clientHeight", { value: height });
  return element;
}

function terminal(
  options: {
    cols?: number;
    rows?: number;
    cellWidth?: number;
    cellHeight?: number;
    overviewRuler?: { width?: number };
  } = {},
): Terminal {
  const value = {
    cols: options.cols ?? 80,
    rows: options.rows ?? 24,
    options: {
      overviewRuler: options.overviewRuler,
      letterSpacing: 0,
      lineHeight: 1,
    },
    resize: vi.fn((cols: number, rows: number) => {
      value.cols = cols;
      value.rows = rows;
    }),
    _core: {
      _renderService: {
        dimensions: {
          css: {
            cell: {
              width: options.cellWidth ?? 8,
              height: options.cellHeight ?? 16,
            },
          },
        },
      },
    },
  };
  return value as unknown as Terminal;
}

describe("terminalScrollbarWidth", () => {
  it("defaults to 14px when overview ruler width is unset", () => {
    expect(terminalScrollbarWidth(undefined)).toBe(14);
    expect(terminalScrollbarWidth({})).toBe(14);
  });

  it("honors an explicit overview ruler width", () => {
    expect(terminalScrollbarWidth({ width: 1 })).toBe(1);
    expect(terminalScrollbarWidth({ width: 0 })).toBe(0);
  });
});

describe("fitTerminal", () => {
  it("fits a shell grid and leaves the TUI stretch alone", () => {
    const term = terminal();
    expect(fitTerminal(term, host(640, 320), "shell")).toEqual({
      cols: 78,
      rows: 20,
    });
    expect(term.resize).toHaveBeenCalledWith(78, 20);
    expect(term.options.letterSpacing).toBe(0);
    expect(term.options.lineHeight).toBe(1);
  });

  it("returns null when the host has no room", () => {
    expect(fitTerminal(terminal(), host(4, 4), "shell")).toBeNull();
  });

  it("returns null when the renderer has no cell size yet", () => {
    const term = terminal({ cellWidth: 0, cellHeight: 0 });
    expect(fitTerminal(term, host(640, 320), "shell")).toBeNull();
  });

  it("rounds up in TUI mode and grows the cell grid", () => {
    const term = terminal({ cellWidth: 10, cellHeight: 10 });
    const result = fitTerminal(term, host(101, 101), "tui");
    expect(result).not.toBeNull();
    expect(result?.cols).toBeGreaterThanOrEqual(10);
    expect(result?.rows).toBeGreaterThanOrEqual(10);
  });
});

describe("grid chrome", () => {
  it("stretches a TUI grid to cover the host", () => {
    const term = terminal({ cols: 10, rows: 10, cellWidth: 8, cellHeight: 8 });
    stretchGridToHost(term, host(100, 100), "tui");
    expect(term.options.letterSpacing).toBeGreaterThan(0);
    expect(term.options.lineHeight).toBeGreaterThan(1);
  });

  it("does nothing for a shell grid", () => {
    const term = terminal({ cols: 10, rows: 10, cellWidth: 8, cellHeight: 8 });
    stretchGridToHost(term, host(100, 100), "shell");
    expect(term.options.letterSpacing).toBe(0);
    expect(term.options.lineHeight).toBe(1);
  });

  it("resets the letter spacing and line height", () => {
    const term = terminal();
    term.options.letterSpacing = 2;
    term.options.lineHeight = 2;
    resetGridStretch(term);
    expect(term.options.letterSpacing).toBe(0);
    expect(term.options.lineHeight).toBe(1);
  });

  it("toggles the alt-screen class and ruler width", () => {
    const term = terminal();
    const outer = document.createElement("div");

    applyTerminalChrome(term, outer, true);
    expect(outer.classList.contains("kernelcode-terminal--alt-screen")).toBe(
      true,
    );
    expect(term.options.overviewRuler).toEqual({ width: 1 });

    applyTerminalChrome(term, outer, false);
    expect(outer.classList.contains("kernelcode-terminal--alt-screen")).toBe(
      false,
    );
    expect(term.options.overviewRuler).toEqual({});
  });
});
