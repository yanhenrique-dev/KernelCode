// @vitest-environment happy-dom
import { act, createElement, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import {
  measureWindowStart,
  TranscriptWindow,
  transcriptVirtualizationEnabled,
  type TranscriptWindowHandle,
} from "./TranscriptWindow";

const turns: Block[][] = Array.from({ length: 5 }, (_, index) => [
  { id: `u${index}`, role: "user", text: `Question ${index}` },
  { id: `a${index}`, role: "assistant", text: `Answer ${index}` },
]);

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("defaults to the measured window in the test environment", () => {
  expect(transcriptVirtualizationEnabled()).toBe(false);
  localStorage.setItem("kernelcode.transcriptVirtualizer", "1");
  expect(transcriptVirtualizationEnabled()).toBe(true);
  localStorage.setItem("kernelcode.transcriptVirtualizer", "0");
  expect(transcriptVirtualizationEnabled()).toBe(false);
});

it("renders the measured slice from the first visible turn", () => {
  const ref = createRef<TranscriptWindowHandle>();
  act(() =>
    root.render(
      createElement(TranscriptWindow, {
        ref,
        virtual: false,
        turns,
        firstIndex: 2,
        scroller: null,
        children: (turn: Block[], index: number) =>
          createElement(
            "div",
            { key: turn[0].id, "data-turn": index },
            turn[0].text,
          ),
      }),
    ),
  );
  const rows = host.querySelectorAll("[data-turn]");
  expect([...rows].map((row) => row.getAttribute("data-turn"))).toEqual([
    "2",
    "3",
    "4",
  ]);
  // The measured path has no virtualizer to scroll.
  expect(() => ref.current?.scrollToIndex(0)).not.toThrow();
});

it("waits for the scroller before mounting the virtual window", () => {
  act(() =>
    root.render(
      createElement(TranscriptWindow, {
        virtual: true,
        turns,
        firstIndex: 0,
        scroller: null,
        children: (turn: Block[], index: number) =>
          createElement("div", { key: turn[0].id, "data-turn": index }),
      }),
    ),
  );
  expect(host.querySelector("[data-transcript-window]")).toBeNull();
});

it("measures the window from the scroller instead of summing child heights", () => {
  const scroller = document.createElement("div");
  const windowed = document.createElement("div");
  Object.defineProperty(scroller, "scrollTop", {
    configurable: true,
    value: 40,
  });
  vi.spyOn(scroller, "getBoundingClientRect").mockReturnValue({
    top: 100,
  } as DOMRect);
  vi.spyOn(windowed, "getBoundingClientRect").mockReturnValue({
    top: 160,
  } as DOMRect);

  expect(measureWindowStart(scroller, windowed)).toBe(100);
});

it("clamps a window that starts above the scroll origin", () => {
  const scroller = document.createElement("div");
  const windowed = document.createElement("div");
  Object.defineProperty(scroller, "scrollTop", {
    configurable: true,
    value: 10,
  });
  vi.spyOn(scroller, "getBoundingClientRect").mockReturnValue({
    top: 100,
  } as DOMRect);
  vi.spyOn(windowed, "getBoundingClientRect").mockReturnValue({
    top: 50,
  } as DOMRect);

  expect(measureWindowStart(scroller, windowed)).toBe(0);
});
