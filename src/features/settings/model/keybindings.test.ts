// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  KEYBINDING_COMMAND_KEYS,
  loadKeybindingOverrides,
  saveKeybindingOverride,
} from "./keybindings";

beforeEach(() => localStorage.clear());

describe("keybinding overrides", () => {
  it("refuses a command the loader would discard", () => {
    expect(() =>
      saveKeybindingOverride("not a command", { disabled: true }),
    ).toThrow("Could not save shortcuts");
    expect(loadKeybindingOverrides()).toEqual({});
  });

  it("persists a known command", () => {
    const command = Object.keys(KEYBINDING_COMMAND_KEYS)[0];
    saveKeybindingOverride(command, { disabled: true });
    expect(loadKeybindingOverrides()[command]).toEqual({ disabled: true });
  });
});
