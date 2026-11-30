// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SearchableProjectPicker } from "./SearchableProjectPicker";

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(activeId?: string) {
  const onSelectProject = vi.fn();
  const onOpen = vi.fn();
  act(() =>
    root.render(
      createElement(SearchableProjectPicker, {
        cwd: "/code/app",
        recents: [{ path: "/code/app", openedAt: 1 }],
        compact: true,
        onSelectProject,
        monos: {
          items: [{ id: "m1", name: "MonoCat", mascot: "cat", color: "#fff" }],
          activeId,
          onOpen,
        },
      }),
    ),
  );
  const trigger = container.querySelector("button")!;
  act(() => trigger.click());
  return { trigger, onSelectProject, onOpen };
}

it("lists monos above the projects and opens one", () => {
  const { trigger, onOpen } = render();
  expect(trigger.getAttribute("aria-label")).toContain("current project app");
  const mono = document.body.querySelector<HTMLButtonElement>(
    '[data-picker-mono="m1"]',
  )!;
  expect(mono.textContent).toContain("MonoCat");
  act(() => mono.click());
  expect(onOpen).toHaveBeenCalledWith("m1");
});

it("slides the highlight from the mono down to the project", async () => {
  render();
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
  const mono = document.body.querySelector<HTMLElement>(
    '[data-picker-mono="m1"]',
  )!;
  const project = document.body.querySelector<HTMLElement>(
    '[data-menu-row="1"]',
  )!;
  expect(
    document.body.querySelector("[data-menu-highlight-pill]"),
  ).not.toBeNull();
  expect(mono.getAttribute("data-menu-highlight")).toBe("");

  act(() => {
    project.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  });
  expect(project.getAttribute("data-menu-highlight")).toBe("");
  expect(mono.getAttribute("data-menu-highlight")).toBeNull();
});

it("shows the open mono, and lets the current project lead back out of it", () => {
  const { trigger, onSelectProject } = render("m1");
  expect(trigger.getAttribute("aria-label")).toContain("current mono MonoCat");
  const project = [...document.body.querySelectorAll("button")].find(
    (button) => button.title === "/code/app",
  )!;
  act(() => project.click());
  expect(onSelectProject).toHaveBeenCalledWith("/code/app");
});
