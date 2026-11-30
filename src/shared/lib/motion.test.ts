// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { reorderMotion, tabCloseDuration } from "./motion";

function setToken(name: string, value: string) {
  document.documentElement.style.setProperty(name, value);
}

afterEach(() => {
  document.documentElement.removeAttribute("style");
});

describe("reorderMotion", () => {
  it("reads the duration token in milliseconds", () => {
    setToken("--motion-reorder-duration", "240ms");
    expect(reorderMotion().duration).toBe(240);
  });

  it("reads a duration token written in seconds", () => {
    setToken("--motion-reorder-duration", "0.24s");
    expect(reorderMotion().duration).toBe(240);
  });

  it("falls back to zero and linear when the tokens are missing", () => {
    expect(reorderMotion()).toEqual({ duration: 0, easing: "linear" });
  });

  it("keeps the easing token when it is set", () => {
    setToken("--motion-ease-out", "cubic-bezier(0.2, 0, 0, 1)");
    expect(reorderMotion().easing).toBe("cubic-bezier(0.2, 0, 0, 1)");
  });
});

describe("tabCloseDuration", () => {
  it("reads the tab close token", () => {
    setToken("--motion-tab-close-duration", "200ms");
    expect(tabCloseDuration()).toBe(200);
  });

  it("keeps the shipped 180ms default when the token is missing or zero", () => {
    expect(tabCloseDuration()).toBe(180);
    setToken("--motion-tab-close-duration", "0ms");
    expect(tabCloseDuration()).toBe(180);
  });
});
