// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSortable } from "./useSortable";

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function pointerEvent(
  type: string,
  init: { pointerId: number; buttons: number; clientX: number },
): Event {
  const event = new Event(type, { bubbles: true });
  Object.assign(event, { pointerType: "mouse", ...init });
  return event;
}

describe("useSortable", () => {
  it("drops a drag whose pointerup never arrived", () => {
    const onReorder = vi.fn();
    let sortable!: ReturnType<typeof useSortable>;
    function Probe() {
      sortable = useSortable(["a", "b", "c"], onReorder, {
        axis: "x",
        onDropOnItem: vi.fn(),
        onDropOnGroup: vi.fn(),
      });
      return null;
    }
    act(() => root.render(createElement(Probe)));

    const handle = document.createElement("div");
    handle.setPointerCapture = vi.fn();
    handle.releasePointerCapture = vi.fn();
    document.body.append(handle);

    act(() => {
      sortable.onItemPointerDown("a", {
        button: 0,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        target: null,
        currentTarget: handle,
      } as never);
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: 40 }),
      );
    });
    expect(sortable.draggingId).toBe("a");

    // The mouse button is up, but its pointerup is lost outside the window.
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointermove", { pointerId: 1, buttons: 0, clientX: 60 }),
      );
    });
    act(() => vi.advanceTimersByTime(400));

    expect(sortable.draggingId).toBeNull();
    expect(onReorder).not.toHaveBeenCalled();
    handle.remove();
  });

  it("detaches the drag listeners when unmounted mid-drag", () => {
    const onReorder = vi.fn();
    let sortable!: ReturnType<typeof useSortable>;
    function Probe() {
      sortable = useSortable(["a", "b", "c"], onReorder);
      return null;
    }
    act(() => root.render(createElement(Probe)));

    const handle = document.createElement("div");
    handle.setPointerCapture = vi.fn();
    handle.releasePointerCapture = vi.fn();
    document.body.append(handle);

    act(() => {
      sortable.onItemPointerDown("a", {
        button: 0,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        target: null,
        currentTarget: handle,
      } as never);
    });
    act(() => {
      window.dispatchEvent(
        pointerEvent("pointermove", { pointerId: 1, buttons: 1, clientX: 40 }),
      );
    });
    expect(sortable.draggingId).toBe("a");

    act(() => root.unmount());
    // Keep a live root for afterEach so this test does not double-unmount.
    root = createRoot(container);

    act(() => {
      window.dispatchEvent(
        pointerEvent("pointerup", { pointerId: 1, buttons: 0, clientX: 40 }),
      );
    });
    expect(onReorder).not.toHaveBeenCalled();
    handle.remove();
  });
});
