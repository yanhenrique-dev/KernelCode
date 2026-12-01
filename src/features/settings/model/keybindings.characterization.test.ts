// @vitest-environment happy-dom
/**
 * Characterization for the keybinding model before it is split into modules.
 * These assertions describe the stored format and the lookup order every
 * caller depends on, so the facade keeps behaving the same after the split.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  KEYBINDINGS,
  currentKeybindings,
  filterKeybindings,
  keybindingPressed,
  keybindingShortcutLabel,
  keybindingShortcutTokens,
  loadKeybindingOverrides,
  matchCustomKeybinding,
  saveKeybindingOverride,
  shortcutMatches,
  subscribeKeybindings,
  validateKeybindingShortcut,
} from "./keybindings";

const OVERRIDES_KEY = "kernelcode.keybindingOverrides";

function event(
  partial: Partial<Parameters<typeof shortcutMatches>[1]>,
): Parameters<typeof shortcutMatches>[1] {
  return {
    code: "",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...partial,
  };
}

beforeEach(() => localStorage.clear());

describe("keybinding defaults", () => {
  it("expands a letter row into the chord saved overrides are checked against", () => {
    expect(validateKeybindingShortcut("App: Search", "Control+KeyK")).toBe(
      "Control+KeyK",
    );
    expect(() =>
      validateKeybindingShortcut("App: Search", "Control+Shift+KeyP"),
    ).toThrow("Already used by App: Command Palette");
  });

  it("expands the digit range and rejects digits outside it", () => {
    expect(
      validateKeybindingShortcut("Tab: Activate 1–8", "Control+Digit8"),
    ).toBe("Control+Digit8");
    expect(() =>
      validateKeybindingShortcut("Tab: Activate 1–8", "Control+Digit9"),
    ).toThrow("1 to 8");
    expect(() =>
      validateKeybindingShortcut("App: Search", "Control+Digit8"),
    ).toThrow("Already used by Tab: Activate 1–8");
  });

  it("rejects the unmodified keys that only fixed rows may use", () => {
    // Escape and F11 stay fixed: the stored-chord grammar needs Ctrl or Alt.
    expect(() => validateKeybindingShortcut("App: Search", "Escape")).toThrow(
      "not a valid shortcut",
    );
    expect(() => validateKeybindingShortcut("App: Search", "F11")).toThrow(
      "not a valid shortcut",
    );
  });

  it("keeps every row in the table shape the settings page renders", () => {
    for (const row of KEYBINDINGS) {
      expect(typeof row.command).toBe("string");
      expect(typeof row.keys).toBe("string");
      expect(typeof row.when).toBe("string");
      if (row.fixed) expect(row.fixed).toBe(true);
    }
  });
});

describe("keybinding override storage", () => {
  it("drops unknown, malformed, and fixed-command entries", () => {
    localStorage.setItem(
      OVERRIDES_KEY,
      JSON.stringify({
        "App: Search": { shortcut: "Meta+Shift+KeyK" },
        "App: Settings": { disabled: true, shortcut: "bogus" },
        "View: Toggle Fullscreen": { disabled: true },
        "App: Go to File": { disabled: false },
        "Unknown: Command": { shortcut: "Control+KeyU" },
      }),
    );

    expect(loadKeybindingOverrides()).toEqual({
      "App: Search": { shortcut: "Control+Shift+KeyK" },
      "App: Settings": { disabled: true },
    });
  });

  it("falls back to an empty object for non-object JSON", () => {
    localStorage.setItem(OVERRIDES_KEY, JSON.stringify([]));
    expect(loadKeybindingOverrides()).toEqual({});

    localStorage.setItem(OVERRIDES_KEY, "not json");
    expect(loadKeybindingOverrides()).toEqual({});
  });

  it("returns a fresh copy so callers cannot mutate the cache", () => {
    saveKeybindingOverride("App: Search", { disabled: true });
    const first = loadKeybindingOverrides();
    first["App: Settings"] = { disabled: true };
    expect(loadKeybindingOverrides()).toEqual({
      "App: Search": { disabled: true },
    });
  });

  it("round-trips a canonical shortcut and removes the key when cleared", () => {
    saveKeybindingOverride("App: Search", {
      shortcut: "Shift+Control+KeyM",
    });
    expect(JSON.parse(localStorage.getItem(OVERRIDES_KEY) ?? "{}")).toEqual({
      "App: Search": { shortcut: "Control+Shift+KeyM" },
    });
    expect(loadKeybindingOverrides()).toEqual({
      "App: Search": { shortcut: "Control+Shift+KeyM" },
    });

    saveKeybindingOverride("App: Search", {});
    expect(localStorage.getItem(OVERRIDES_KEY)).toBeNull();
  });

  it("refuses to persist a fixed or unknown command", () => {
    for (const command of ["View: Toggle Fullscreen", "not a command"]) {
      expect(() =>
        saveKeybindingOverride(command, { shortcut: "Control+KeyQ" }),
      ).toThrow("Could not save shortcuts");
    }
    expect(loadKeybindingOverrides()).toEqual({});
  });

  it("reports a failed write and leaves the stored table unchanged", () => {
    const setItem = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    try {
      expect(() =>
        saveKeybindingOverride("App: Search", { disabled: true }),
      ).toThrow("Could not save shortcuts");
    } finally {
      setItem.mockRestore();
    }
    expect(loadKeybindingOverrides()).toEqual({});
  });

  it("notifies subscribers on save and stops after unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeKeybindings(listener);
    saveKeybindingOverride("App: Search", { disabled: true });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    saveKeybindingOverride("App: Search", {});
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("keybinding event resolution", () => {
  it("matches by code, not by the layout's produced character", () => {
    expect(
      shortcutMatches(
        "Control+KeyQ",
        event({ code: "KeyQ", ctrlKey: true, shiftKey: false }),
      ),
    ).toBe(true);
    expect(
      shortcutMatches("Control+Comma", event({ code: "Comma", ctrlKey: true })),
    ).toBe(true);
    expect(
      shortcutMatches(
        "Control+Comma",
        event({ code: "Comma", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe(false);
    expect(
      shortcutMatches(
        "Control+Shift+Comma",
        event({ code: "Comma", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe(true);
    // AZERTY: the physical KeyA is the key labelled Q; matching stays physical.
    expect(
      shortcutMatches("Control+KeyA", event({ code: "KeyA", ctrlKey: true })),
    ).toBe(true);
  });

  it("finds a saved custom chord only, not the defaults", () => {
    expect(
      matchCustomKeybinding(event({ code: "KeyK", metaKey: true })),
    ).toBeNull();
    saveKeybindingOverride("App: Search", {
      shortcut: "Control+Shift+KeyM",
    });
    expect(
      matchCustomKeybinding(
        event({ code: "KeyM", ctrlKey: true, shiftKey: true }),
      ),
    ).toBe("App: Search");
  });

  it("lets a custom binding override or disable the default match", () => {
    saveKeybindingOverride("App: Search", {
      shortcut: "Control+Shift+KeyM",
    });
    expect(
      keybindingPressed(
        "App: Search",
        event({ code: "KeyM", ctrlKey: true, shiftKey: true }),
        true,
      ),
    ).toBe(true);
    expect(
      keybindingPressed(
        "App: Search",
        event({ code: "KeyK", metaKey: true }),
        true,
      ),
    ).toBe(false);

    saveKeybindingOverride("App: Search", { disabled: true });
    expect(keybindingPressed("App: Search", event({}), true)).toBe(false);
  });
});

describe("keybinding display helpers", () => {
  it("uses the custom label and tokens, and null when disabled", () => {
    expect(keybindingShortcutLabel("App: Search", "Ctrl+K")).toBe("Ctrl+K");
    expect(keybindingShortcutTokens("App: Search", "Ctrl+K")).toBe("Ctrl+K");

    saveKeybindingOverride("App: Search", {
      shortcut: "Control+Shift+KeyM",
    });
    expect(keybindingShortcutLabel("App: Search", "Ctrl+K")).toBe(
      "Ctrl+Shift+M",
    );
    expect(keybindingShortcutTokens("App: Search", "Ctrl+K")).toBe(
      "Control+Shift+M",
    );

    saveKeybindingOverride("App: Search", { disabled: true });
    expect(keybindingShortcutLabel("App: Search", "Ctrl+K")).toBeNull();
    expect(keybindingShortcutTokens("App: Search", "Ctrl+K")).toBeNull();
  });

  it("renders the current table and filters by command, keys, and when", () => {
    saveKeybindingOverride("App: Search", {
      shortcut: "Control+Shift+KeyM",
    });
    const rows = currentKeybindings();
    expect(rows.find((row) => row.command === "App: Search")?.keys).toBe(
      "Ctrl+Shift+M",
    );
    expect(rows.find((row) => row.command === "App: Settings")?.keys).toBe(
      "Ctrl+,",
    );

    expect(
      filterKeybindings(rows, "ctrl+shift+m").map((row) => row.command),
    ).toEqual(["App: Search"]);
    expect(
      filterKeybindings(rows, "always").every((row) => row.when === "Always"),
    ).toBe(true);
    expect(filterKeybindings(rows, "   ")).toBe(rows);
  });

  it("shows the disabled status in the table", () => {
    saveKeybindingOverride("App: Search", { disabled: true });
    expect(
      currentKeybindings().find((row) => row.command === "App: Search")?.keys,
    ).toBe("Disabled");
  });
});
