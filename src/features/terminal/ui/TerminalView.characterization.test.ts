// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IBufferRange, ITerminalOptions } from "@xterm/xterm";
import * as layout from "../model/terminalLayout";
import { TerminalView } from "./TerminalView";

vi.mock("../../../platform/tauri/opener", () => ({
  openUrl: vi.fn(async () => {}),
}));

const pty = vi.hoisted(() => ({
  spawnPty: vi.fn(
    async (_id: string, _cwd: string, _cols: number, _rows: number) => {},
  ),
  killPty: vi.fn(async (_id: string) => {}),
  resizePty: vi.fn(async (_id: string, _cols: number, _rows: number) => {}),
  writePty: vi.fn(async (_id: string, _data: string) => {}),
  subscribePty: vi.fn(
    (
      _id: string,
      _onData: (data: Uint8Array) => void,
      _onExit: (code: number | null) => void,
    ) => () => {},
  ),
  getPtyStatus: vi.fn(async (_id: string) => ({
    foreground: null as string | null,
  })),
}));
vi.mock("../../../platform/tauri/pty", () => pty);

vi.mock("../model/terminalLayout", () => ({
  fitTerminal: vi.fn(() => null),
  applyTerminalChrome: vi.fn(),
  resetGridStretch: vi.fn(),
}));

type FakeTerminal = {
  cols: number;
  rows: number;
  options: ITerminalOptions;
  element: HTMLElement | null;
  selection: string;
  pasteCalls: string[];
  written: string[];
  focusCount: number;
  disposed: boolean;
  setBufferType: (type: string) => void;
};

const xterm = vi.hoisted(() => ({
  options: [] as ITerminalOptions[],
  instances: [] as FakeTerminal[],
  dataHandlers: [] as Array<(data: string) => void>,
  renderHandlers: [] as Array<() => void>,
  bufferHandlers: [] as Array<() => void>,
  oscHandlers: new Map<number, (data: string) => boolean | Promise<boolean>>(),
  keyHandlers: [] as Array<(event: KeyboardEvent) => boolean>,
  wheelHandlers: [] as Array<() => boolean>,
  disposals: { data: 0, osc: 0, render: 0, buffer: 0 },
}));

vi.mock("@xterm/xterm", () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    options: ITerminalOptions;
    element: HTMLElement | null = null;
    selection = "";
    pasteCalls: string[] = [];
    written: string[] = [];
    focusCount = 0;
    disposed = false;
    buffer = {
      active: { type: "normal" },
      onBufferChange: (handler: () => void) => {
        xterm.bufferHandlers.push(handler);
        return {
          dispose: () => {
            xterm.disposals.buffer += 1;
          },
        };
      },
    };
    parser = {
      registerOscHandler: (
        code: number,
        handler: (data: string) => boolean | Promise<boolean>,
      ) => {
        xterm.oscHandlers.set(code, handler);
        return {
          dispose: () => {
            xterm.disposals.osc += 1;
          },
        };
      },
    };

    constructor(options: ITerminalOptions) {
      this.options = options;
      xterm.options.push(options);
      xterm.instances.push(this);
    }

    open(host: HTMLElement) {
      this.element = host;
    }

    loadAddon() {}

    focus() {
      this.focusCount += 1;
    }

    dispose() {
      this.disposed = true;
    }

    writeln(text: string) {
      this.written.push(text);
    }

    write(data: string | Uint8Array, callback?: () => void) {
      this.written.push(typeof data === "string" ? data : String(data));
      callback?.();
    }

    paste(text: string) {
      this.pasteCalls.push(text);
    }

    getSelection() {
      return this.selection;
    }

    hasSelection() {
      return this.selection.length > 0;
    }

    setBufferType(type: string) {
      this.buffer.active.type = type;
    }

    onData(handler: (data: string) => void) {
      xterm.dataHandlers.push(handler);
      return {
        dispose: () => {
          xterm.disposals.data += 1;
        },
      };
    }

    onRender(handler: () => void) {
      xterm.renderHandlers.push(handler);
      return {
        dispose: () => {
          xterm.disposals.render += 1;
        },
      };
    }

    attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) {
      xterm.keyHandlers.push(handler);
    }

    attachCustomWheelEventHandler(handler: () => boolean) {
      xterm.wheelHandlers.push(handler);
    }
  },
}));

let root: Root | undefined;
let container: HTMLElement;
let frames: FrameRequestCallback[];
let resizeHandler: (() => void) | undefined;
let observerDisconnects: number;

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function mount(
  props: Partial<Parameters<typeof TerminalView>[0]> = {},
): Promise<{ term: FakeTerminal; outer: HTMLElement; host: HTMLElement }> {
  await act(async () => {
    root?.render(
      createElement(TerminalView, {
        id: "term-1",
        cwd: "/tmp",
        active: true,
        ...props,
      }),
    );
  });
  await flush();
  const term = xterm.instances[0];
  const outer = container.querySelector<HTMLElement>(".kernelcode-terminal");
  const host = container.querySelector<HTMLElement>(
    ".kernelcode-terminal-host",
  );
  if (!term || !outer || !host) throw new Error("terminal did not mount");
  return { term, outer, host };
}

beforeEach(() => {
  pty.spawnPty.mockReset().mockImplementation(async () => {});
  pty.killPty.mockReset().mockImplementation(async () => {});
  pty.resizePty.mockReset().mockImplementation(async () => {});
  pty.writePty.mockReset().mockImplementation(async () => {});
  pty.subscribePty.mockReset().mockImplementation(() => () => {});
  pty.getPtyStatus
    .mockReset()
    .mockImplementation(async () => ({ foreground: null }));

  xterm.options.length = 0;
  xterm.instances.length = 0;
  xterm.dataHandlers.length = 0;
  xterm.renderHandlers.length = 0;
  xterm.bufferHandlers.length = 0;
  xterm.oscHandlers.clear();
  xterm.keyHandlers.length = 0;
  xterm.wheelHandlers.length = 0;
  xterm.disposals = { data: 0, osc: 0, render: 0, buffer: 0 };

  frames = [];
  resizeHandler = undefined;
  observerDisconnects = 0;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(handler: () => void) {
        resizeHandler = handler;
      }
      observe() {}
      disconnect() {
        observerDisconnects += 1;
      }
    },
  );
  vi.mocked(layout.fitTerminal).mockReset().mockReturnValue(null);
  vi.mocked(layout.applyTerminalChrome).mockClear();
  vi.mocked(layout.resetGridStretch).mockClear();

  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  await flush();
  container.remove();
  root = undefined;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("TerminalView characterisation", () => {
  it("mounts the historical xterm options, DOM shell and initial PTY size", async () => {
    const { term, outer, host } = await mount();

    expect(outer.classList.contains("flex")).toBe(true);
    expect(host.parentElement).toBe(outer);
    expect(term.element).toBe(host);
    expect(xterm.options[0]).toMatchObject({
      cursorBlink: true,
      cursorStyle: "bar",
      fontSize: 13,
      lineHeight: 1,
      letterSpacing: 0,
      scrollback: 2000,
      allowTransparency: true,
      smoothScrollDuration: 0,
    });
    expect(xterm.options[0]?.theme?.background).toBe("#00000000");
    expect(typeof xterm.options[0]?.linkHandler?.activate).toBe("function");
    expect(pty.spawnPty).toHaveBeenCalledTimes(1);
    expect(pty.spawnPty).toHaveBeenCalledWith("term-1", "/tmp", 80, 24);
  });

  it("forwards typed input, clipboard events and OSC color queries", async () => {
    const { term, host } = await mount();

    xterm.dataHandlers[0]?.("echo hi\n");
    await flush();
    expect(pty.writePty).toHaveBeenCalledWith("term-1", "echo hi\n");

    term.selection = "selected";
    const copied = new DataTransfer();
    host.dispatchEvent(
      new ClipboardEvent("copy", { clipboardData: copied, cancelable: true }),
    );
    expect(copied.getData("text/plain")).toBe("selected");

    const pasted = new DataTransfer();
    pasted.setData("text/plain", "pasted text");
    host.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: pasted, cancelable: true }),
    );
    expect(term.pasteCalls).toEqual(["pasted text"]);

    term.selection = "";
    const key = (init: KeyboardEventInit) =>
      xterm.keyHandlers[0]?.(new KeyboardEvent("keydown", init));
    expect(key({ key: "c", ctrlKey: true })).toBe(true);
    term.selection = "selected";
    expect(key({ key: "c", ctrlKey: true })).toBe(false);
    term.selection = "";
    expect(key({ key: "c", metaKey: true })).toBe(false);
    expect(key({ key: "c", ctrlKey: true, altKey: true })).toBe(true);
    expect(key({ key: "v", ctrlKey: true })).toBe(false);
    expect(key({ key: "a", ctrlKey: true })).toBe(true);

    pty.writePty.mockClear();
    for (const code of [10, 11, 12]) {
      const handler = xterm.oscHandlers.get(code);
      if (!handler) throw new Error(`missing OSC ${code} handler`);
      expect(await handler("?")).toBe(true);
    }
    await flush();
    expect(pty.writePty).toHaveBeenCalledTimes(3);
    for (const code of [10, 11, 12]) {
      expect(
        String(
          pty.writePty.mock.calls.find(([, data]) =>
            String(data).startsWith(`\x1b]${code};rgb:`),
          )?.[1],
        ),
      ).toMatch(new RegExp(`^\\x1b\\]${code};rgb:[0-9a-f]{2}`, "i"));
    }
  });

  it("resizes the PTY only on grid changes and tracks the alternate screen", async () => {
    const { term, outer } = await mount();
    const initialFrame = frames.shift();
    initialFrame?.(0);
    await flush();

    vi.mocked(layout.fitTerminal).mockReturnValue({ cols: 100, rows: 30 });
    resizeHandler?.();
    frames.shift()?.(0);
    await flush();
    expect(pty.resizePty).toHaveBeenCalledWith("term-1", 100, 30);

    resizeHandler?.();
    frames.shift()?.(0);
    await flush();
    expect(pty.resizePty).toHaveBeenCalledTimes(1);

    vi.mocked(layout.fitTerminal).mockReturnValue({ cols: 120, rows: 40 });
    resizeHandler?.();
    frames.shift()?.(0);
    await flush();
    expect(pty.resizePty).toHaveBeenLastCalledWith("term-1", 120, 40);

    term.setBufferType("alternate");
    xterm.bufferHandlers[0]?.();
    frames.shift()?.(0);
    await flush();
    expect(layout.applyTerminalChrome).toHaveBeenCalledWith(term, outer, true);
    expect(layout.fitTerminal).toHaveBeenLastCalledWith(
      term,
      expect.anything(),
      "tui",
    );

    term.setBufferType("normal");
    xterm.bufferHandlers[0]?.();
    frames.shift()?.(0);
    await flush();
    expect(layout.resetGridStretch).toHaveBeenCalledWith(term);
    expect(layout.applyTerminalChrome).toHaveBeenLastCalledWith(
      term,
      outer,
      false,
    );
  });

  it("releases every subscription, observer and PTY on unmount", async () => {
    const { term } = await mount();

    await act(async () => {
      root?.unmount();
    });
    await flush();
    root = undefined;

    expect(term.disposed).toBe(true);
    expect(pty.killPty).toHaveBeenCalledTimes(1);
    expect(observerDisconnects).toBe(1);
    expect(xterm.disposals).toEqual({
      data: 1,
      osc: 3,
      render: 1,
      buffer: 1,
    });
  });

  it("focuses the terminal only when active and on shell mouse down", async () => {
    const { term, outer } = await mount({ active: false });
    expect(term.focusCount).toBe(0);

    await act(async () => {
      root?.render(
        createElement(TerminalView, {
          id: "term-1",
          cwd: "/tmp",
          active: true,
        }),
      );
    });
    expect(term.focusCount).toBe(1);

    act(() => {
      outer.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(term.focusCount).toBe(2);
  });

  it("keeps plain wheel scrolling off alternate buffers", async () => {
    const { term } = await mount();
    const wheel = xterm.wheelHandlers[0];
    if (!wheel) throw new Error("missing wheel handler");

    expect(wheel()).toBe(true);
    term.setBufferType("alternate");
    expect(wheel()).toBe(false);
    term.setBufferType("normal");
    term.element?.classList.add("enable-mouse-events");
    expect(wheel()).toBe(true);
  });

  it("lets the OSC 8 handler pass its link through to the opener guard", async () => {
    await mount();
    const handler = xterm.options[0]?.linkHandler;
    if (!handler) throw new Error("missing link handler");
    const range: IBufferRange = {
      start: { x: 1, y: 1 },
      end: { x: 1, y: 1 },
    };
    // The guard itself is covered by TerminalView.test.ts; this asserts the
    // composed option still carries the same activation entry point.
    expect(() =>
      handler.activate(new MouseEvent("click"), "https://example.com", range),
    ).not.toThrow();
  });
});
