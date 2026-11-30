import { describe, expect, it } from "vitest";
import { isFullscreenShortcut } from "./fullscreenKeybinding";

function key(partial: Partial<Parameters<typeof isFullscreenShortcut>[0]>) {
  return {
    code: "",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    ...partial,
  };
}

describe("isFullscreenShortcut", () => {
  it("claims F11 on its own", () => {
    expect(isFullscreenShortcut(key({ code: "F11" }))).toBe(true);
  });

  it("leaves every modified F11 to the surface that owns it", () => {
    expect(isFullscreenShortcut(key({ code: "F11", ctrlKey: true }))).toBe(
      false,
    );
    expect(isFullscreenShortcut(key({ code: "F11", altKey: true }))).toBe(false);
    expect(isFullscreenShortcut(key({ code: "F11", shiftKey: true }))).toBe(
      false,
    );
    expect(isFullscreenShortcut(key({ code: "F11", metaKey: true }))).toBe(
      false,
    );
  });

  it("ignores the other function keys", () => {
    expect(isFullscreenShortcut(key({ code: "F10" }))).toBe(false);
    expect(isFullscreenShortcut(key({ code: "KeyF" }))).toBe(false);
    expect(isFullscreenShortcut(key({ code: "Escape" }))).toBe(false);
  });

  it("does not fire while an IME is composing", () => {
    expect(isFullscreenShortcut(key({ code: "F11", isComposing: true }))).toBe(
      false,
    );
  });
});
