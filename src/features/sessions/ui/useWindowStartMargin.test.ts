// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { measureWindowStart } from "./TranscriptWindow";
import { useWindowStartMargin } from "./useWindowStartMargin";

vi.mock("./TranscriptWindow", () => ({
  measureWindowStart: vi.fn(() => 100),
}));

const measure = vi.mocked(measureWindowStart);

let root: Root;
let container: HTMLDivElement;
let resizeCallback: (() => void) | null = null;

class FakeResizeObserver {
  constructor(callback: () => void) {
    resizeCallback = callback;
  }
  observe() {}
  disconnect() {}
}

function mount(virtual = true) {
  let margin = -1;
  function Probe() {
    const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
    margin = useWindowStartMargin({
      virtual,
      scroller,
      visible: true,
      bottomAligned: false,
      turnCount: 3,
      loadingEarlier: false,
      loadEarlierError: false,
    });
    return createElement(
      "div",
      { ref: setScroller },
      createElement(
        "div",
        { "data-transcript-content": "" },
        createElement("div", { "data-transcript-window": "" }),
      ),
    );
  }
  act(() => root.render(createElement(Probe)));
  return () => margin;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  measure.mockReturnValue(100);
  resizeCallback = null;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useWindowStartMargin", () => {
  it("stays at zero when the transcript is not virtual", () => {
    expect(mount(false)()).toBe(0);
    expect(measure).not.toHaveBeenCalled();
  });

  it("measures the content above the virtual window", () => {
    expect(mount()()).toBe(100);
    expect(measure).toHaveBeenCalled();
  });

  it("re-measures when the content above resizes", () => {
    const margin = mount();
    measure.mockReturnValue(160);
    act(() => resizeCallback?.());
    expect(margin()).toBe(160);
  });
});
