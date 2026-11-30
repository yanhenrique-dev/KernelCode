// @vitest-environment happy-dom
import { act, createElement, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearTranscriptHighlights,
  paintTranscriptHighlights,
} from "../model/transcriptHighlights";
import { useTranscriptSearch } from "./useTranscriptSearch";

vi.mock("../model/transcriptHighlights", () => ({
  clearTranscriptHighlights: vi.fn(),
  paintTranscriptHighlights: vi.fn(),
  transcriptMutationNeedsRepaint: vi.fn(() => false),
  transcriptWordRanges: vi.fn(() => ({ matches: [], current: null })),
}));

const clear = vi.mocked(clearTranscriptHighlights);
const paint = vi.mocked(paintTranscriptHighlights);

let root: Root;
let container: HTMLDivElement;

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
  vi.clearAllMocks();
});

function mount() {
  let api!: ReturnType<typeof useTranscriptSearch>;
  function Probe() {
    const scroller = useRef<HTMLDivElement>(null);
    api = useTranscriptSearch({
      scroller,
      visible: true,
      visibleTurnCount: 1,
      openWork: {},
    });
    return createElement("div", { ref: scroller });
  }
  act(() => root.render(createElement(Probe)));
  return { get: () => api };
}

describe("useTranscriptSearch", () => {
  it("paints when a query is set and clears when it empties", () => {
    const { get } = mount();
    act(() => get().setSearchQuery("needle"));
    expect(paint).toHaveBeenCalled();
    act(() => get().setSearchQuery(""));
    expect(clear).toHaveBeenCalled();
  });

  it("exposes the current match id", () => {
    const { get } = mount();
    act(() => get().setSearchCurrent("block-1"));
    expect(get().searchCurrent).toBe("block-1");
  });
});
