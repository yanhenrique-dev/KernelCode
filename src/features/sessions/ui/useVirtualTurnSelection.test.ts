// @vitest-environment happy-dom
import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Block } from "../model/session";
import { useVirtualTurnSelection } from "./useVirtualTurnSelection";

const turns = [
  [{ id: "a" } as Block],
  [{ id: "b" } as Block],
  [{ id: "c" } as Block],
];

let root: Root;
let container: HTMLDivElement;

function selectionFor(nodes: HTMLElement[]) {
  return {
    isCollapsed: false,
    rangeCount: 1,
    getRangeAt: () => ({
      intersectsNode: (node: Node) => nodes.includes(node as HTMLElement),
    }),
    anchorNode: nodes[0] ?? null,
    focusNode: nodes[0] ?? null,
  } as unknown as Selection;
}

function mount(virtual = true) {
  let selected: number[] = [];
  function Probe() {
    const scroller = useRef<HTMLDivElement>(null);
    const turnRef = useRef(turns);
    selected = useVirtualTurnSelection({
      virtual,
      scroller,
      turns: turnRef,
    });
    return createElement(
      "div",
      { ref: scroller },
      createElement("div", { "data-transcript-turn": "a" }),
      createElement("div", { "data-transcript-turn": "b" }),
      createElement("div", { "data-transcript-turn": "c" }),
    );
  }
  act(() => root.render(createElement(Probe)));
  return { get: () => selected };
}

function emitSelection(selection: Selection) {
  vi.stubGlobal("getSelection", () => selection);
  act(() => {
    document.dispatchEvent(new Event("selectionchange"));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useVirtualTurnSelection", () => {
  it("returns no turns when the window is not virtual", () => {
    const { get } = mount(false);
    const rows = container.querySelectorAll<HTMLElement>(
      "[data-transcript-turn]",
    );
    emitSelection(selectionFor([rows[1]]));
    expect(get()).toEqual([]);
  });

  it("collects the selected rows in document order", () => {
    const { get } = mount();
    const rows = container.querySelectorAll<HTMLElement>(
      "[data-transcript-turn]",
    );
    emitSelection(selectionFor([rows[2], rows[0]]));
    expect(get()).toEqual([0, 2]);
  });

  it("clears when the selection collapses", () => {
    const { get } = mount();
    const rows = container.querySelectorAll<HTMLElement>(
      "[data-transcript-turn]",
    );
    emitSelection(selectionFor([rows[1]]));
    expect(get()).toEqual([1]);
    emitSelection({
      isCollapsed: true,
      rangeCount: 0,
    } as unknown as Selection);
    expect(get()).toEqual([]);
  });
});
