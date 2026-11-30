import { describe, expect, it } from "vitest";

import {
  canonicalShortcut,
  isShortcut,
  shortcutFromKeyEvent,
  shortcutLabel,
  shortcutPreview,
} from "./keybindingShortcut";

describe("keybinding shortcut", () => {
  it("records physical keys and displays the chosen combination", () => {
    const shortcut = shortcutFromKeyEvent({
      code: "KeyK",
      metaKey: false,
      ctrlKey: true,
      altKey: true,
      shiftKey: false,
    });
    expect(shortcut).toBe("Control+Option+KeyK");
    expect(shortcutLabel(shortcut ?? "")).toBe("Ctrl+Alt+K");
    expect(
      shortcutPreview({
        metaKey: false,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
      }),
    ).toBe("Ctrl+");
    expect(
      shortcutPreview(
        {
          metaKey: false,
          ctrlKey: true,
          altKey: false,
          shiftKey: false,
        },
        "KeyK",
      ),
    ).toBe("Ctrl+K");
    expect(
      shortcutFromKeyEvent({
        code: "Digit2",
        metaKey: false,
        ctrlKey: true,
        altKey: false,
        shiftKey: true,
      }),
    ).toBe("Control+Shift+Digit2");
  });

  it("ignores Super and rejects plain typing, modifier keys, and unsupported codes", () => {
    expect(
      shortcutFromKeyEvent({
        code: "KeyK",
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
      }),
    ).toBeNull();
    expect(
      shortcutFromKeyEvent({
        code: "Space",
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: true,
      }),
    ).toBeNull();
    expect(
      shortcutFromKeyEvent({
        code: "MetaLeft",
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
      }),
    ).toBeNull();
    expect(isShortcut("Shift+Space")).toBe(false);
    expect(isShortcut("Control+Control+Space")).toBe(false);
    expect(isShortcut("Command+KeyK")).toBe(false);
    expect(isShortcut("Control+KeyK")).toBe(true);
  });

  it("migrates stored Command and Meta chords to Control", () => {
    expect(canonicalShortcut("Command+KeyK")).toBe("Control+KeyK");
    expect(canonicalShortcut("Meta+Shift+KeyM")).toBe("Control+Shift+KeyM");
    expect(canonicalShortcut("Shift+Command+KeyM")).toBe("Control+Shift+KeyM");
  });

  it("records Option chords", () => {
    const alt = shortcutFromKeyEvent({
      code: "KeyK",
      metaKey: false,
      ctrlKey: false,
      altKey: true,
      shiftKey: false,
    });
    expect(alt).toBe("Option+KeyK");
    const altShift = shortcutFromKeyEvent({
      code: "KeyK",
      metaKey: false,
      ctrlKey: false,
      altKey: true,
      shiftKey: true,
    });
    expect(altShift).toBe("Option+Shift+KeyK");
    expect(
      shortcutFromKeyEvent({
        code: "KeyK",
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: true,
      }),
    ).toBeNull();

    expect(isShortcut("Option+KeyK")).toBe(true);
  });
});
