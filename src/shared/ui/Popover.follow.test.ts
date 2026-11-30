// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Popover } from "./Popover";

let root: Root;
let container: HTMLDivElement;
let anchor: HTMLButtonElement;
let anchorLeft = 100;

function frame() {
  return document.querySelector<HTMLElement>("[data-popover-side]");
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  anchorLeft = 100;
  container = document.createElement("div");
  anchor = document.createElement("button");
  anchor.getBoundingClientRect = () =>
    ({
      left: anchorLeft,
      right: anchorLeft + 80,
      top: 500,
      bottom: 520,
      width: 80,
      height: 20,
      x: anchorLeft,
      y: 500,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.append(anchor, container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  anchor.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("follows the anchor when the footer reflows while open", async () => {
  act(() =>
    root.render(
      createElement(
        Popover,
        { open: true, anchor, side: "top", align: "start" },
        "Body",
      ),
    ),
  );
  expect(frame()!.style.left).toBe("100px");

  anchorLeft = 48;
  await act(async () => {
    vi.advanceTimersByTime(300);
  });

  expect(frame()!.style.left).toBe("48px");
});
