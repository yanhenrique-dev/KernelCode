// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFullscreen } from "./useFullscreen";

const native = vi.hoisted(() => ({
  isFullscreen: vi.fn(),
  setFullscreen: vi.fn(),
  onResized: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isFullscreen: native.isFullscreen,
    setFullscreen: native.setFullscreen,
    onResized: native.onResized,
  }),
}));

let container: HTMLDivElement;
let root: Root;
let resized: (() => void) | undefined;
let fullscreen = false;

function Harness() {
  const { fullscreen, toggle } = useFullscreen();
  return createElement("button", {
    type: "button",
    "data-fullscreen": String(fullscreen),
    onClick: toggle,
  });
}

const state = () =>
  container.querySelector("button")?.getAttribute("data-fullscreen");

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fullscreen = false;
  native.isFullscreen
    .mockReset()
    .mockImplementation(async () => fullscreen);
  native.setFullscreen.mockReset().mockImplementation(async (next: boolean) => {
    fullscreen = next;
  });
  native.onResized.mockReset().mockImplementation((callback: () => void) => {
    resized = callback;
    return Promise.resolve(() => {});
  });
  resized = undefined;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useFullscreen", () => {
  it("starts windowed and follows the window's own state", async () => {
    native.isFullscreen.mockResolvedValue(true);
    await act(async () => root.render(createElement(Harness)));
    expect(state()).toBe("true");
  });

  it("toggles the window and adopts the new state", async () => {
    await act(async () => root.render(createElement(Harness)));
    expect(state()).toBe("false");
    await act(async () => {
      container.querySelector("button")?.click();
    });
    expect(native.setFullscreen).toHaveBeenCalledWith(true);
    expect(state()).toBe("true");
    await act(async () => {
      container.querySelector("button")?.click();
    });
    expect(native.setFullscreen).toHaveBeenLastCalledWith(false);
    expect(state()).toBe("false");
  });

  it("re-syncs when the compositor resizes the window", async () => {
    await act(async () => root.render(createElement(Harness)));
    expect(state()).toBe("false");
    native.isFullscreen.mockResolvedValue(true);
    await act(async () => {
      resized?.();
    });
    expect(state()).toBe("true");
  });

  it("keeps working when the window API rejects", async () => {
    native.isFullscreen.mockRejectedValue(new Error("no window"));
    await act(async () => root.render(createElement(Harness)));
    expect(state()).toBe("false");
    await act(async () => {
      container.querySelector("button")?.click();
    });
    expect(native.setFullscreen).not.toHaveBeenCalled();
    expect(state()).toBe("false");
  });
});
