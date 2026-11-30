// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  onEscape.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const onEscape = vi.fn();

function render() {
  root.render(
    createElement(Modal, { title: "Example", onClose: onEscape, children: "Body" }),
  );
}

function panel() {
  return document.querySelector<HTMLElement>('[role="dialog"]')!;
}

function panelContent() {
  return document.querySelector<HTMLElement>(".modal-panel")!;
}

const escape = () =>
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });

it("fades out before the parent's onClose runs", async () => {
  await act(async () => render());
  expect(panelContent()!.className).not.toContain("modal-panel-out");
  escape();
  expect(panelContent()!.className).toContain("modal-panel-out");
  expect(document.querySelector(".modal-backdrop-out")).not.toBeNull();
  expect(onEscape).not.toHaveBeenCalled();

  await act(async () => {
    vi.advanceTimersByTime(180);
  });
  expect(onEscape).toHaveBeenCalledTimes(1);
});

it("ignores a repeat request while the exit is running", async () => {
  await act(async () => render());
  escape();
  await act(async () => {
    vi.advanceTimersByTime(90);
  });
  escape();
  await act(async () => {
    vi.advanceTimersByTime(90);
  });
  expect(onEscape).toHaveBeenCalledTimes(1);
});

it("centers the panel in the viewport", async () => {
  await act(async () => render());
  // The panel centers through static layout (grid), never a transform:
  // fractional translate offsets resample the compositor layer and blur text.
  expect(panel()!.className).toContain("max-h-[calc(100dvh-32px)]");
  expect(panel()!.closest(".place-items-center")).not.toBeNull();
  expect(panel()!.className).not.toContain("-translate-x-1/2");
});
