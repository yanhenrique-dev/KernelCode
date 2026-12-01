// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NativePopupHost } from "./NativePopupHost";
import { InDialog, Popover, popoverExitTiming } from "./Popover";
import { LAYER } from "../lib/layers";

let container: HTMLDivElement;
let root: Root;
let anchor: HTMLButtonElement;
let onDismiss: ReturnType<typeof vi.fn>;

function anchorRect(left = 100): DOMRect {
  return {
    left,
    right: left + 80,
    top: 500,
    bottom: 520,
    width: 80,
    height: 20,
    x: left,
    y: 500,
    toJSON: () => ({}),
  } as DOMRect;
}

function render(children: ReactNode = "Body", props = {}) {
  root.render(
    createElement(
      Popover,
      { open: true, anchor, onDismiss, ...props },
      children,
    ),
  );
}

function frame() {
  return document.querySelector<HTMLElement>("[data-popover-side]");
}

function surface() {
  return frame()?.firstElementChild?.nextElementSibling as HTMLElement | null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  popoverExitTiming.ms = 0;
  onDismiss = vi.fn();
  anchor = document.createElement("button");
  anchor.textContent = "Anchor";
  anchor.getBoundingClientRect = () => anchorRect();
  container = document.createElement("div");
  document.body.append(anchor, container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  anchor.remove();
  vi.unstubAllGlobals();
  popoverExitTiming.ms = 0;
});

it("keeps the web frame, backdrop and surface markup stable", () => {
  act(() =>
    render(createElement("button", { type: "button" }, "Run"), {
      side: "top",
      align: "end",
      gap: 4,
      width: 240,
      maxHeight: 200,
      rounded: "rounded-2xl",
      className: "menu-surface",
      style: { color: "red" },
      "data-testid": "menu",
    }),
  );

  const placed = frame()!;
  const content = placed.querySelector<HTMLElement>('[data-testid="menu"]')!;
  expect(placed.outerHTML).toMatchInlineSnapshot(
    `"<div data-popover-side="top" style="position: fixed; left: 8px; width: 240px; max-height: 200px; z-index: 80; bottom: 272px;" class="isolate overflow-hidden border border-content/10 shadow-xl rounded-2xl"><div aria-hidden="true" class="pointer-events-none absolute inset-0 z-0 rounded-[inherit] backdrop-blur-xl popover-backdrop"></div><div data-testid="menu" data-popover-side="top" style="max-height: 198px; color: red;" class="popover-open relative z-[1] outline-none menu-surface"><button type="button">Run</button></div></div>"`,
  );
  expect(placed.className).toContain(
    "isolate overflow-hidden border border-content/10 shadow-xl rounded-2xl",
  );
  expect(placed.dataset.popoverSide).toBe("top");
  expect(placed.hasAttribute("data-dialog-popover")).toBe(false);
  expect(placed.style.zIndex).toBe(String(LAYER.popover));
  expect(placed.firstElementChild?.className).toContain("popover-backdrop");
  expect(content.className).toBe(
    "popover-open relative z-[1] outline-none menu-surface",
  );
  expect(content.style.maxHeight).toBe("198px");
  expect(content.style.color).toBe("red");
  expect(placed.textContent).toBe("Run");
});

it("keeps the bare frame without the glass children", () => {
  act(() => render("Bare", { bare: true, constrainHeight: false }));

  const placed = frame()!;
  const content = placed.firstElementChild as HTMLElement;
  expect(placed.className).toBe("");
  expect(placed.children).toHaveLength(1);
  expect(content.className).toBe("popover-open relative z-[1] outline-none ");
  expect(content.style.maxHeight).toBe("");
});

it("raises a dialog popover above the dialog and marks the frame", () => {
  act(() =>
    root.render(
      createElement(
        InDialog.Provider,
        { value: true },
        createElement(
          Popover,
          {
            open: true,
            anchor,
            onDismiss,
            layer: LAYER.submenu,
          },
          "In dialog",
        ),
      ),
    ),
  );

  const placed = frame()!;
  expect(placed.dataset.dialogPopover).toBe("true");
  expect(placed.style.zIndex).toBe(
    String(LAYER.dialogPopover + (LAYER.submenu - LAYER.popover)),
  );
});

it("focuses the surface when autoFocus is on", () => {
  act(() => render("Focus", { autoFocus: true, tabIndex: -1 }));

  expect(document.activeElement).toBe(surface());
});

it("handles Escape with preventDefault and stopPropagation", () => {
  act(() => render());
  const event = new KeyboardEvent("keydown", {
    key: "Escape",
    cancelable: true,
  });
  const stop = vi.spyOn(event, "stopPropagation");

  let dispatched = true;
  act(() => {
    dispatched = window.dispatchEvent(event);
  });

  expect(dispatched).toBe(false);
  expect(stop).toHaveBeenCalledOnce();
  expect(onDismiss).toHaveBeenCalledExactlyOnceWith("escape");
});

it("leaves Escape alone when dismissal on Escape is disabled", () => {
  act(() => render("Body", { dismissOnEscape: false }));
  const event = new KeyboardEvent("keydown", {
    key: "Escape",
    cancelable: true,
  });

  let dispatched = true;
  act(() => {
    dispatched = window.dispatchEvent(event);
  });

  expect(dispatched).toBe(true);
  expect(onDismiss).not.toHaveBeenCalled();
});

it("dismisses on an outside pointer but not inside the surface or anchor", () => {
  act(() => render(createElement("button", null, "Inside")));
  const content = surface()!;

  act(() => {
    content.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    anchor.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  });
  expect(onDismiss).not.toHaveBeenCalled();

  act(() => {
    document.body.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );
  });
  expect(onDismiss).toHaveBeenCalledExactlyOnceWith("outside");
});

it("treats a matching ignore selector as inside", () => {
  const ignored = document.createElement("div");
  ignored.className = "keep-open";
  document.body.append(ignored);
  act(() => render("Body", { ignore: ".keep-open" }));

  act(() => {
    ignored.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  });

  expect(onDismiss).not.toHaveBeenCalled();
  ignored.remove();
});

it("keeps the native popup contract inside its host", () => {
  const host = document.createElement("div");
  document.body.append(host);
  act(() =>
    root.render(
      createElement(
        NativePopupHost.Provider,
        { value: host },
        createElement(
          Popover,
          {
            open: true,
            anchor,
            onDismiss,
            className: "native-surface",
            maxHeight: 200,
            style: { color: "blue" },
            placementAnchor: anchor,
            side: "right",
            gap: 12,
          },
          "Native body",
        ),
      ),
    ),
  );

  const native = host.querySelector<HTMLElement>(".native-surface")!;
  expect(host.children).toHaveLength(1);
  expect(native.className).toBe("relative w-full outline-none native-surface");
  expect(native.style.maxHeight).toBe("200px");
  expect(native.style.color).toBe("blue");
  expect(native.hasAttribute("data-popover-side")).toBe(false);
  expect(native.textContent).toBe("Native body");

  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  expect(onDismiss).toHaveBeenCalledExactlyOnceWith("escape");
  host.remove();
});
