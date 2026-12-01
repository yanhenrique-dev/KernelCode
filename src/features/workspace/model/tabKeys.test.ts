import { describe, expect, it, vi } from "vitest";
import {
  adjacentItemId,
  deferUnhandledEscape,
  focusedBusyAgentSessionId,
  shouldHandleListNavigation,
  shouldStopFocusedTurnOnEscape,
  tabCommand,
  tabCommandForKeybinding,
  tabCommandKeybinding,
} from "./tabKeys";

function key(
  partial: Partial<
    Pick<
      KeyboardEvent,
      | "key"
      | "code"
      | "metaKey"
      | "ctrlKey"
      | "altKey"
      | "shiftKey"
      | "isComposing"
      | "defaultPrevented"
      | "repeat"
    >
  >,
): KeyboardEvent {
  return {
    isComposing: false,
    defaultPrevented: false,
    repeat: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    key: "",
    code: "",
    ...partial,
  } as KeyboardEvent;
}

describe("tabCommand", () => {
  it("archives with Ctrl+Shift+A and ignores Super+Shift+A", () => {
    expect(tabCommand(key({ key: "A", ctrlKey: true, shiftKey: true }))).toBe(
      "archive-session",
    );
    expect(
      tabCommand(key({ key: "a", metaKey: true, shiftKey: true })),
    ).toBeNull();
  });

  it.each([
    {},
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { ctrlKey: true, shiftKey: true, altKey: true },
    { ctrlKey: true, shiftKey: true, isComposing: true },
    { ctrlKey: true, shiftKey: true, repeat: true },
  ])("leaves other A key events alone (%j)", (modifiers) => {
    expect(tabCommand(key({ key: "a", ...modifiers }))).toBeNull();
  });

  it("opens a terminal pane with ctrl-backtick", () => {
    expect(
      tabCommand(key({ key: "`", code: "Backquote", ctrlKey: true })),
    ).toBe("new-terminal");
  });

  it("opens a terminal workspace tab with shift-ctrl-backtick", () => {
    expect(
      tabCommand(
        key({ key: "~", code: "Backquote", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe("new-terminal-tab");
  });

  it("closes all tabs with Ctrl+Shift+W and ignores Super+Shift+W", () => {
    expect(tabCommand(key({ key: "W", ctrlKey: true, shiftKey: true }))).toBe(
      "close-all",
    );
    expect(
      tabCommand(key({ key: "w", metaKey: true, shiftKey: true })),
    ).toBeNull();
    expect(tabCommand(key({ key: "w", ctrlKey: true }))).toBe("close");
  });

  it("keeps Ctrl+Tab separate from the adjacent tab shortcut", () => {
    expect(tabCommand(key({ key: "Tab", ctrlKey: true }))).toBe("cycle-next");
    expect(tabCommand(key({ key: "Tab", ctrlKey: true, shiftKey: true }))).toBe(
      "cycle-prev",
    );
  });

  it("keeps existing tab chrome bindings", () => {
    expect(tabCommand(key({ key: "t", ctrlKey: true }))).toBe("new");
    expect(tabCommand(key({ key: "t", ctrlKey: true, altKey: true }))).toBe(
      "close-others",
    );
    expect(
      tabCommand(key({ key: "t", metaKey: true, altKey: true })),
    ).toBeNull();
    expect(tabCommand(key({ key: "d", ctrlKey: true }))).toBe("split-right");
    expect(tabCommand(key({ key: "j", ctrlKey: true }))).toBe(
      "toggle-terminal",
    );
  });

  it("walks tab visit history with ctrl-brackets", () => {
    expect(
      tabCommand(key({ key: "[", code: "BracketLeft", ctrlKey: true })),
    ).toBe("back");
    expect(
      tabCommand(key({ key: "]", code: "BracketRight", ctrlKey: true })),
    ).toBe("forward");
  });

  it("keeps shift-ctrl-brackets as adjacent tab cycle", () => {
    expect(
      tabCommand(
        key({ key: "{", code: "BracketLeft", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe("prev");
    expect(
      tabCommand(
        key({ key: "}", code: "BracketRight", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe("next");
  });

  it("uses shift-ctrl arrows for session and project navigation", () => {
    expect(
      tabCommand(key({ key: "ArrowUp", ctrlKey: true, shiftKey: true })),
    ).toBe("prev-session");
    expect(
      tabCommand(key({ key: "ArrowDown", ctrlKey: true, shiftKey: true })),
    ).toBe("next-session");
    expect(
      tabCommand(key({ key: "ArrowLeft", ctrlKey: true, shiftKey: true })),
    ).toBe("prev-project");
    expect(
      tabCommand(key({ key: "ArrowRight", ctrlKey: true, shiftKey: true })),
    ).toBe("next-project");
  });

  it("activates digits with Ctrl when the layout needs Shift to type them", () => {
    expect(
      tabCommand(
        key({ key: "1", code: "Digit1", ctrlKey: true, shiftKey: true }),
      ),
    ).toEqual({ activate: 0 });
    expect(
      tabCommand(
        key({ key: "8", code: "Digit8", ctrlKey: true, shiftKey: true }),
      ),
    ).toEqual({ activate: 7 });
    expect(
      tabCommand(
        key({ key: "9", code: "Digit9", ctrlKey: true, shiftKey: true }),
      ),
    ).toEqual({ activate: -1 });
    expect(
      tabCommand(key({ key: "1", code: "Digit1", ctrlKey: true })),
    ).toEqual({ activate: 0 });
  });

  it("keeps Shift+digit as a distinct chord where it produces a symbol", () => {
    // US layout: Ctrl+Shift+1 reports "!" for Digit1. That is not the fixed
    // Ctrl+1 tab contract, so it must not activate the first tab.
    expect(
      tabCommand(
        key({ key: "!", code: "Digit1", ctrlKey: true, shiftKey: true }),
      ),
    ).toBeNull();
  });

  it("uses unshifted ctrl arrows to switch sessions in the current tab", () => {
    expect(tabCommand(key({ key: "ArrowUp", ctrlKey: true }))).toBe(
      "prev-session-in-tab",
    );
    expect(tabCommand(key({ key: "ArrowDown", ctrlKey: true }))).toBe(
      "next-session-in-tab",
    );
    expect(
      tabCommand(
        key({ key: "ArrowUp", ctrlKey: true, altKey: true, shiftKey: true }),
      ),
    ).toBeNull();
  });

  it("maps parsed commands to configurable keybinding rows", () => {
    expect(tabCommandKeybinding("new")).toBe("Tab: New");
    expect(tabCommandKeybinding("cycle-next")).toBe("Tab: Cycle Next");
    expect(tabCommandKeybinding({ activate: 0 })).toBe("Tab: Activate 1–8");
    expect(tabCommandKeybinding({ activate: -1 })).toBe("Tab: Activate Last");
    expect(tabCommandKeybinding({ focus: "left" })).toBe("Pane: Focus Left");
  });

  it("maps custom keybinding rows back to commands", () => {
    expect(tabCommandForKeybinding("Tab: New", key({ key: "y" }))).toBe("new");
    expect(
      tabCommandForKeybinding("Tab: Activate 1–8", key({ code: "Digit3" })),
    ).toEqual({ activate: 2 });
    expect(
      tabCommandForKeybinding("Pane: Focus Down", key({ key: "ArrowDown" })),
    ).toEqual({ focus: "down" });
  });

  it("cycles ordered item ids and wraps at both ends", () => {
    expect(adjacentItemId(["a", "b", "c"], "b", 1)).toBe("c");
    expect(adjacentItemId(["a", "b", "c"], "c", 1)).toBe("a");
    expect(adjacentItemId(["a", "b", "c"], "a", -1)).toBe("c");
    expect(adjacentItemId(["a", "b", "c"], "missing", 1)).toBe("a");
    expect(adjacentItemId(["a", "b", "c"], "missing", -1)).toBe("c");
    expect(adjacentItemId([], "a", 1)).toBeNull();
  });

  it("allows navigation from an empty composer", () => {
    expect(
      shouldHandleListNavigation({
        blockedTarget: true,
        emptyComposerTarget: true,
        surfaceOpen: false,
      }),
    ).toBe(true);
  });

  it("blocks list navigation while another text or app surface owns focus", () => {
    expect(
      shouldHandleListNavigation({
        blockedTarget: false,
        emptyComposerTarget: false,
        surfaceOpen: false,
      }),
    ).toBe(true);
    expect(
      shouldHandleListNavigation({
        blockedTarget: true,
        emptyComposerTarget: false,
        surfaceOpen: false,
      }),
    ).toBe(false);
    expect(
      shouldHandleListNavigation({
        blockedTarget: false,
        emptyComposerTarget: false,
        surfaceOpen: true,
      }),
    ).toBe(false);
    expect(
      shouldHandleListNavigation({
        blockedTarget: true,
        emptyComposerTarget: true,
        surfaceOpen: true,
      }),
    ).toBe(false);
  });
});

describe("shouldStopFocusedTurnOnEscape", () => {
  const escape = (partial: Partial<KeyboardEvent> = {}) =>
    key({ key: "Escape", ...partial });

  it("stops a busy focused agent turn on plain Escape", () => {
    expect(
      shouldStopFocusedTurnOnEscape(escape(), {
        inTerminal: false,
        focusedSessionBusy: true,
      }),
    ).toBe(true);
  });

  it("does not steal Escape that another surface already handled", () => {
    expect(
      shouldStopFocusedTurnOnEscape(escape({ defaultPrevented: true }), {
        inTerminal: false,
        focusedSessionBusy: true,
      }),
    ).toBe(false);
  });

  it("leaves terminal Escape and idle sessions alone", () => {
    expect(
      shouldStopFocusedTurnOnEscape(escape(), {
        inTerminal: true,
        focusedSessionBusy: true,
      }),
    ).toBe(false);
    expect(
      shouldStopFocusedTurnOnEscape(escape(), {
        inTerminal: false,
        focusedSessionBusy: false,
      }),
    ).toBe(false);
  });

  it("ignores modified, composing, or repeated Escape", () => {
    for (const partial of [
      { metaKey: true },
      { ctrlKey: true },
      { altKey: true },
      { shiftKey: true },
      { isComposing: true },
      { repeat: true },
    ]) {
      expect(
        shouldStopFocusedTurnOnEscape(escape(partial), {
          inTerminal: false,
          focusedSessionBusy: true,
        }),
      ).toBe(false);
    }
  });
});

describe("focusedBusyAgentSessionId", () => {
  const tabs = [{ id: "tab-a", focusedId: "session-a" }];
  const sessions = [{ id: "session-a", busy: true }];

  it("returns only the busy agent session in the exact active tab", () => {
    expect(focusedBusyAgentSessionId("tab-a", tabs, sessions, false)).toBe(
      "session-a",
    );
    expect(
      focusedBusyAgentSessionId("missing", tabs, sessions, false),
    ).toBeNull();
  });

  it("does not stop through diff, terminal-dock, editor, or idle focus", () => {
    expect(
      focusedBusyAgentSessionId(
        "tab-a",
        [{ ...tabs[0], diffFocused: true }],
        sessions,
        false,
      ),
    ).toBeNull();
    expect(focusedBusyAgentSessionId("tab-a", tabs, sessions, true)).toBeNull();
    expect(
      focusedBusyAgentSessionId(
        "tab-a",
        [{ id: "tab-a", focusedId: "editor-pane" }],
        sessions,
        false,
      ),
    ).toBeNull();
    expect(
      focusedBusyAgentSessionId(
        "tab-a",
        tabs,
        [{ id: "session-a", busy: false }],
        false,
      ),
    ).toBeNull();
  });
});

describe("deferUnhandledEscape", () => {
  const escape = (partial: Partial<KeyboardEvent> = {}) =>
    key({ key: "Escape", ...partial });

  it("waits for later keydown handlers before stopping the session", async () => {
    vi.useFakeTimers();
    try {
      const event = escape() as KeyboardEvent & { defaultPrevented: boolean };
      const stop = vi.fn();
      deferUnhandledEscape(event, stop);

      // Browsers can flush microtasks between listeners on the same target.
      await Promise.resolve();
      expect(stop).not.toHaveBeenCalled();

      Object.defineProperty(event, "defaultPrevented", { value: true });
      vi.runAllTimers();
      expect(stop).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("runs after the keydown dispatch when Escape stays unhandled", () => {
    let deferred: (() => void) | undefined;
    let stopped = false;
    deferUnhandledEscape(
      escape(),
      () => {
        stopped = true;
      },
      (callback) => {
        deferred = callback;
      },
    );
    expect(stopped).toBe(false);
    deferred?.();
    expect(stopped).toBe(true);
  });

  it("yields to a later same-dispatch Escape handler", () => {
    let deferred: (() => void) | undefined;
    let stopped = false;
    const event = escape() as KeyboardEvent & { defaultPrevented: boolean };
    deferUnhandledEscape(
      event,
      () => {
        stopped = true;
      },
      (callback) => {
        deferred = callback;
      },
    );
    Object.defineProperty(event, "defaultPrevented", { value: true });
    deferred?.();
    expect(stopped).toBe(false);
  });

  it("does not schedule an already-handled or repeated Escape", () => {
    let scheduled = 0;
    const defer = () => {
      scheduled += 1;
    };
    deferUnhandledEscape(escape({ defaultPrevented: true }), () => {}, defer);
    deferUnhandledEscape(escape({ repeat: true }), () => {}, defer);
    expect(scheduled).toBe(0);
  });
});
