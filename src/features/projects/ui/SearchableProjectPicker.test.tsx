// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  SearchableProjectPicker,
  pickerProjects,
} from "./SearchableProjectPicker";

const RECENTS = [
  { path: "/code/app", openedAt: 3 },
  { path: "/code/other", openedAt: 2 },
  { path: "/code/third", openedAt: 1 },
];

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

type Overrides = Partial<Parameters<typeof SearchableProjectPicker>[0]>;

function render(overrides: Overrides = {}) {
  const onSelectProject = vi.fn();
  const onOpenProject = vi.fn();
  act(() =>
    root.render(
      createElement(SearchableProjectPicker, {
        cwd: "/code/app",
        recents: RECENTS,
        onSelectProject,
        onOpenProject,
        ...overrides,
      }),
    ),
  );
  return { onSelectProject, onOpenProject };
}

function open(): HTMLElement {
  act(() => container.querySelector("button")!.click());
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  expect(dialog).not.toBeNull();
  return dialog!;
}

function search(dialog: HTMLElement): HTMLInputElement {
  return dialog.querySelector<HTMLInputElement>("input")!;
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(input: HTMLElement, key: string, extra: KeyboardEventInit = {}) {
  act(() =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, ...extra }),
    ),
  );
}

it("focuses the search field and filters projects by name and path", () => {
  const { onSelectProject } = render();
  const dialog = open();
  const input = search(dialog);
  expect(document.activeElement).toBe(input);
  expect(input.placeholder).toBe("Search projects...");
  expect(
    [...dialog.querySelectorAll<HTMLElement>("[data-menu-row]")].map(
      (row) => row.getAttribute("title"),
    ),
  ).toEqual(["/code/app", "/code/other", "/code/third"]);

  type(input, "THIRD");
  const rows = dialog.querySelectorAll<HTMLElement>("[data-menu-row]");
  expect(rows).toHaveLength(1);
  expect(rows[0].getAttribute("title")).toBe("/code/third");

  act(() => rows[0].click());
  expect(onSelectProject).toHaveBeenCalledWith("/code/third");
});

it("shows the empty message when no project matches", () => {
  render();
  const dialog = open();
  type(search(dialog), "does-not-exist");
  expect(dialog.querySelectorAll("[data-menu-row]")).toHaveLength(0);
  expect(dialog.textContent).toContain("No projects found");
});

it("moves the highlight with the arrows and selects it with Enter", () => {
  const { onSelectProject } = render();
  const dialog = open();
  const input = search(dialog);
  const rows = () => [
    ...dialog.querySelectorAll<HTMLElement>("[data-menu-row]"),
  ];
  expect(rows()[0].getAttribute("data-menu-highlight")).toBe("");

  press(input, "ArrowDown");
  expect(rows()[0].getAttribute("data-menu-highlight")).toBeNull();
  expect(rows()[1].getAttribute("data-menu-highlight")).toBe("");

  press(input, "ArrowDown");
  expect(rows()[2].getAttribute("data-menu-highlight")).toBe("");

  press(input, "ArrowUp");
  expect(rows()[1].getAttribute("data-menu-highlight")).toBe("");

  press(input, "Enter");
  expect(onSelectProject).toHaveBeenCalledWith("/code/other");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("does not select the current project but closes the picker", () => {
  const { onSelectProject } = render();
  const dialog = open();
  act(() => dialog.querySelector<HTMLElement>('[title="/code/app"]')!.click());
  expect(onSelectProject).not.toHaveBeenCalled();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("opens the context menu for the highlighted or pointed project", () => {
  const onProjectContextMenu = vi.fn();
  render({ onProjectContextMenu });
  const dialog = open();
  const input = search(dialog);
  press(input, "ContextMenu");
  expect(onProjectContextMenu).toHaveBeenLastCalledWith(
    "/code/app",
    expect.any(Number),
    expect.any(Number),
    input,
  );

  const row = dialog.querySelector<HTMLElement>('[title="/code/other"]')!;
  act(() =>
    row.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 12,
        clientY: 34,
      }),
    ),
  );
  expect(onProjectContextMenu).toHaveBeenLastCalledWith(
    "/code/other",
    12,
    34,
    input,
  );
});

it("closes before running the footer actions", () => {
  const onCreate = vi.fn();
  const { onOpenProject } = render({
    monos: {
      items: [{ id: "m1", name: "MonoCat", mascot: "cat", color: "#fff" }],
      onOpen: vi.fn(),
      onCreate,
    },
  });
  const dialog = open();
  expect(search(dialog).placeholder).toBe("Search monos and projects...");

  const newProject = [...dialog.querySelectorAll("button")].find(
    (button) => button.textContent === "New project",
  )!;
  act(() => newProject.click());
  expect(onOpenProject).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[role="dialog"]')).toBeNull();

  const reopened = open();
  const newMono = [...reopened.querySelectorAll("button")].find(
    (button) => button.textContent === "New mono",
  )!;
  act(() => newMono.click());
  expect(onCreate).toHaveBeenCalledTimes(1);
});

it("puts the current project first, even when the rail lacks it", () => {
  expect(
    pickerProjects(
      [
        { path: "/code/app", openedAt: 3 },
        { path: "/code/other", openedAt: 2 },
      ],
      "/code/third",
    ).map((project) => project.path),
  ).toEqual(["/code/third", "/code/app", "/code/other"]);

  expect(
    pickerProjects(RECENTS, "/code/app").map((project) => project.path),
  ).toEqual(["/code/app", "/code/other", "/code/third"]);
});
