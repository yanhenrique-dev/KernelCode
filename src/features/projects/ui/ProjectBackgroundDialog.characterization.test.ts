// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectBackgroundDialog } from "./ProjectBackgroundDialog";
import {
  loadProjectChatBackgroundSettings,
  saveProjectChatBackgroundSettings,
} from "../model/projectChatBackground";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  convertFileSrc: (path: string) => path,
}));

let root: Root;
let container: HTMLDivElement;

function mockLocalStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
    clear: () => data.clear(),
  });
}

async function render(project: string, locked = false) {
  await act(async () =>
    root.render(
      createElement(ProjectBackgroundDialog, {
        project,
        name: "Alpha",
        locked,
        onClose: vi.fn(),
      }),
    ),
  );
}

async function changeRange(element: HTMLInputElement, value: number) {
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(async () => {
    setValue.call(element, String(value));
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mockLocalStorage();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("Preview unavailable in test");
    }),
  );
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("project background dialog characterization", () => {
  it("persists opacity and scope for the selected project", async () => {
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.png",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "empty",
      effect: "none",
    });
    await render("/work/alpha");

    const empty = document.querySelector<HTMLInputElement>(
      '[aria-label="Project background visibility in empty chats"]',
    )!;
    await changeRange(empty, 42);
    expect(loadProjectChatBackgroundSettings("/work/alpha")).toMatchObject({
      emptyOpacity: 0.42,
      sessionOpacity: 0.3,
      scope: "empty",
    });

    const all = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
      .find((button) => button.textContent === "All sessions")!;
    await act(async () => all.click());
    expect(loadProjectChatBackgroundSettings("/work/alpha")?.scope).toBe("all");
  });

  it("persists an effect parameter for the selected project", async () => {
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.png",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "dither",
    });
    await render("/work/alpha");

    const threshold = document.querySelector<HTMLInputElement>(
      '[aria-label="Brightness cutoff"]',
    )!;
    await changeRange(threshold, 0.4);
    expect(
      loadProjectChatBackgroundSettings("/work/alpha")?.effectParams?.[
        "dither.threshold"
      ],
    ).toBe(0.4);
  });

  it("clears the image and the stored setting when removed", async () => {
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.png",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "none",
    });
    await render("/work/alpha");

    const remove = [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Remove background")!;
    await act(async () => remove.click());

    expect(loadProjectChatBackgroundSettings("/work/alpha")).toBeNull();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "Choose image",
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "No background selected",
    );
  });
});
