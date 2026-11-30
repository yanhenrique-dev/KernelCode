// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Popover, popoverExitTiming } from "./Popover";

let container: HTMLDivElement;
let root: Root;
let onDismiss: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  popoverExitTiming.ms = 180;
  onDismiss = vi.fn();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  popoverExitTiming.ms = 0;
});

function render(open: boolean, children: ReactNode = "Body") {
  root.render(
    createElement(
      Popover,
      { open, onDismiss, anchor: { x: 10, y: 10 } },
      children,
    ),
  );
}

function frame() {
  return document.querySelector<HTMLElement>(".popover-out");
}

function escape() {
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
}

it("keeps the frame mounted for the fade before removing it", async () => {
  await act(async () => render(true));
  expect(frame()).toBeNull();
  expect(document.body.textContent).toContain("Body");

  await act(async () => render(false));
  expect(frame()).not.toBeNull();
  expect(frame()!.textContent).toContain("Body");

  await act(async () => {
    vi.advanceTimersByTime(popoverExitTiming.ms);
  });
  expect(frame()).toBeNull();
  expect(document.body.textContent).not.toContain("Body");
});

it("fades the last content when the parent clears it on close", async () => {
  await act(async () => render(true));
  await act(async () => render(false, null));

  expect(frame()?.textContent).toContain("Body");
});

it("reports a dismiss at once and still fades out", async () => {
  await act(async () => render(true));
  escape();

  expect(onDismiss).toHaveBeenCalledWith("escape");
  expect(frame()).not.toBeNull();

  await act(async () => {
    vi.advanceTimersByTime(popoverExitTiming.ms);
  });
  expect(frame()).toBeNull();
  expect(document.body.textContent).not.toContain("Body");
});

it("ignores a repeat dismiss while the exit runs", async () => {
  await act(async () => render(true));
  escape();
  expect(onDismiss).toHaveBeenCalledTimes(1);

  await act(async () => {
    vi.advanceTimersByTime(90);
  });
  escape();
  expect(onDismiss).toHaveBeenCalledTimes(1);

  await act(async () => {
    vi.advanceTimersByTime(90);
  });
  expect(frame()).toBeNull();
  expect(document.body.textContent).not.toContain("Body");
});
