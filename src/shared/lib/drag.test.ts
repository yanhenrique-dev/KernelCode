// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import {
  EXPLORER_FILE_POINTER_DRAG_EVENT,
  emitExplorerFilePointerDrag,
  setGrabbing,
  suppressTextSelection,
} from "./drag";

afterEach(() => {
  document.body.style.cursor = "";
  document.documentElement.classList.remove("is-reordering");
});

describe("emitExplorerFilePointerDrag", () => {
  it("dispatches the drag detail on the shared event name", () => {
    let detail: unknown;
    const listener = (event: Event) => {
      detail = (event as CustomEvent).detail;
    };
    window.addEventListener(EXPLORER_FILE_POINTER_DRAG_EVENT, listener);
    try {
      emitExplorerFilePointerDrag({ type: "move", path: "/a.ts", x: 10, y: 20 });
    } finally {
      window.removeEventListener(EXPLORER_FILE_POINTER_DRAG_EVENT, listener);
    }
    expect(detail).toEqual({ type: "move", path: "/a.ts", x: 10, y: 20 });
  });
});

describe("setGrabbing", () => {
  it("sets and clears the body cursor", () => {
    setGrabbing(true);
    expect(document.body.style.cursor).toBe("grabbing");
    setGrabbing(false);
    expect(document.body.style.cursor).toBe("");
  });
});

describe("suppressTextSelection", () => {
  it("blocks selectstart and marks the document while the gesture runs", () => {
    const stop = suppressTextSelection();
    expect(document.documentElement.classList.contains("is-reordering")).toBe(
      true,
    );

    const event = new Event("selectstart", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    stop();
    expect(document.documentElement.classList.contains("is-reordering")).toBe(
      false,
    );
    const after = new Event("selectstart", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});
