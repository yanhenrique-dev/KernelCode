// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RevealHeight } from "./RevealHeight";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.effects;
});

function render(open: boolean) {
  act(() =>
    root.render(
      createElement(RevealHeight, {
        open,
        children: createElement("p", null, "Body"),
      }),
    ),
  );
}

describe("RevealHeight", () => {
  it("finishes the close when the app's Reduced effects turn animations off", () => {
    document.documentElement.dataset.effects = "reduced";
    render(true);
    render(false);
    expect(container.querySelector("p")).toBeNull();
  });

  it("finishes the close when animationend never arrives", () => {
    render(true);
    render(false);
    expect(container.querySelector("p")).not.toBeNull();
    act(() => vi.advanceTimersByTime(500));
    expect(container.querySelector("p")).toBeNull();
  });
});
