// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ComposerTaskDock } from "./ComposerTaskDock";
import { saveLocale } from "../../../shared/lib/locale";
import type { TaskListItem } from "../model/session";

const items: TaskListItem[] = [
  { id: "one", text: "Map the codebase", status: "completed" },
  { id: "two", text: "Audit the backend", status: "in_progress" },
  { id: "three", text: "Write the report", status: "pending" },
  { id: "four", text: "Run the full suite", status: "pending" },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  saveLocale("en");
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("ComposerTaskDock", () => {
  it("shows the current task and remaining count", () => {
    act(() => root.render(createElement(ComposerTaskDock, { items })));
    const dock = container.querySelector("[data-composer-task-dock]");
    expect(dock?.textContent).toContain("Audit the backend");
    expect(dock?.textContent).toContain("2 left");
    expect(dock?.textContent).toContain("1 of 4");
  });

  it("expands the full list and closes with Escape", () => {
    act(() => root.render(createElement(ComposerTaskDock, { items })));
    const button = container.querySelector("button");
    act(() => button?.click());
    expect(
      container.querySelector("[data-task-dock-panel]")?.textContent,
    ).toContain("Write the report");
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(container.querySelector("[data-task-dock-panel]")).toBeNull();
  });

  it("anchors the list above the trigger, over the transcript's scroll button", () => {
    act(() => root.render(createElement(ComposerTaskDock, { items })));
    const trigger = container.querySelector("button");
    act(() => trigger?.click());
    const panel = container.querySelector("[data-task-dock-panel]");
    // Wired as a disclosure: the trigger owns the panel it expands.
    expect(trigger?.getAttribute("aria-expanded")).toBe("true");
    expect(trigger?.getAttribute("aria-controls")).toBe(panel?.id);
    // Above the trigger, spanning its width, and painted over the transcript's
    // floating scroll button instead of under it.
    expect(panel?.className).toContain("bottom-full");
    expect(panel?.className).toContain("inset-x-0");
    expect(panel?.className).toContain("z-30");
  });

  it("renders nothing when no task is active or pending", () => {
    act(() =>
      root.render(
        createElement(ComposerTaskDock, {
          items: [{ id: "done", text: "Done", status: "completed" }],
        }),
      ),
    );
    expect(container.querySelector("[data-composer-task-dock]")).toBeNull();
  });
});
