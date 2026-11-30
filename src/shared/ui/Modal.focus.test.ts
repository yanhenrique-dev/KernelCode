// @vitest-environment happy-dom
import { act, createElement, Fragment, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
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

function Harness() {
  const [open, setOpen] = useState(false);
  return createElement(
    Fragment,
    null,
    createElement(
      "button",
      { id: "trigger", onClick: () => setOpen(true) },
      "Open",
    ),
    open
      ? createElement(Modal, {
          title: "Example",
          description: "Useful description",
          onClose: () => setOpen(false),
          children: [
            createElement("button", { id: "first", key: "first" }, "First"),
            createElement("button", { id: "last", key: "last" }, "Last"),
          ],
        })
      : null,
  );
}

async function openModal() {
  await act(async () => {
    root.render(createElement(Harness));
  });
  const trigger = document.getElementById("trigger") as HTMLButtonElement;
  trigger.focus();
  await act(async () => {
    trigger.click();
  });
  return trigger;
}

function tab(shiftKey = false) {
  const event = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  document.activeElement!.dispatchEvent(event);
  return event;
}

it("moves focus into the dialog and describes it", async () => {
  await openModal();
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(document.activeElement?.id).toBe("first");
  const describedBy = dialog.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
  expect(document.getElementById(describedBy!)?.textContent).toBe(
    "Useful description",
  );
});

it("wraps Tab and Shift+Tab inside the dialog", async () => {
  await openModal();
  (document.getElementById("last") as HTMLButtonElement).focus();
  expect(tab().defaultPrevented).toBe(true);
  expect(document.activeElement?.id).toBe("first");
  expect(tab(true).defaultPrevented).toBe(true);
  expect(document.activeElement?.id).toBe("last");
});

it("returns focus to the trigger after closing", async () => {
  const trigger = await openModal();
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  await act(async () => {
    vi.advanceTimersByTime(180);
  });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});
