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

describe("project background dialog", () => {
  it("offers only the image when locked to a dimmed Haze", async () => {
    saveProjectChatBackgroundSettings("mono:a", {
      path: "/backgrounds/mono.png",
      emptyOpacity: 0.24,
      sessionOpacity: 0.24,
      scope: "all",
      effect: "gradient-blur",
    });

    await act(async () =>
      root.render(
        createElement(ProjectBackgroundDialog, {
          project: "mono:a",
          name: "MonoCrab",
          locked: true,
          onClose: vi.fn(),
        }),
      ),
    );
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Change image");
    expect(dialog.textContent).toContain("Remove background");
    expect(dialog.textContent).not.toContain("Background effect");
    expect(dialog.querySelector('input[type="range"]')).toBeNull();
    expect(dialog.querySelectorAll('[role="radiogroup"]')).toHaveLength(1);
    expect(dialog.querySelector('[data-chat-bg-stage="image"]')).not.toBeNull();
    const empty = [...dialog.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
      .find((button) => button.textContent?.startsWith("Empty chat"))!;
    await act(async () => empty.click());
    expect(dialog.querySelector(".gradient-blur-background")).not.toBeNull();
  });

  it("previews a gradient source and offers only non-pixel effects", async () => {
    saveProjectChatBackgroundSettings("/work/alpha", {
      source: {
        kind: "gradient",
        type: "linear",
        angle: 160,
        stops: [
          { at: 0, color: "#0f172a" },
          { at: 1, color: "#334155" },
        ],
      },
      path: "",
      emptyOpacity: 0.3,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "none",
    });

    await act(async () =>
      root.render(
        createElement(ProjectBackgroundDialog, {
          project: "/work/alpha",
          name: "Alpha",
          onClose: vi.fn(),
        }),
      ),
    );

    const artwork = document.querySelector<HTMLElement>(
      ".chat-background-fade",
    )!;
    expect(artwork.style.getPropertyValue("--chat-background-image")).toContain(
      "linear-gradient",
    );
    expect(document.querySelector(".chat-background-artwork")).not.toBeNull();
    expect(
      document.querySelector<HTMLElement>('[role="dialog"]')?.textContent,
    ).toContain("Change image");

    const trigger = document.querySelector<HTMLButtonElement>(
      '[aria-label="Project background effect: None"]',
    )!;
    await act(async () => trigger.click());
    const options = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '[role="listbox"][aria-label="Project background effect"] [role="option"]',
      ),
    ).map((option) => option.textContent);
    expect(options.some((label) => label?.includes("Haze"))).toBe(true);
    expect(options.some((label) => label?.includes("Dither"))).toBe(false);
  });

  it("changes the effect only for the selected project", async () => {
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.png",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "none",
    });
    saveProjectChatBackgroundSettings("/work/beta", {
      path: "/backgrounds/beta.png",
      emptyOpacity: 0.2,
      sessionOpacity: 0.3,
      scope: "all",
      effect: "ascii",
    });

    await act(async () =>
      root.render(
        createElement(ProjectBackgroundDialog, {
          project: "/work/alpha",
          name: "Alpha",
          onClose: vi.fn(),
        }),
      ),
    );
    const dialog = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-modal="true"]',
    )!;
    expect(dialog.className).toContain("max-h-[calc(100dvh-32px)]");
    // The dialog centers through static layout; no transform may wrap it or
    // its compositor layer gets resampled at fractional offsets (blurry text).
    expect(dialog.closest(".place-items-center")).not.toBeNull();
    expect(dialog.parentElement?.className).not.toContain("-translate");

    const heading = Array.from(dialog.querySelectorAll("span")).find(
      (node) => node.textContent === "Background effect",
    )!;
    expect(heading.nextElementSibling?.textContent).toBe(
      "Shows the original artwork.",
    );
    expect(
      heading.parentElement?.nextElementSibling?.querySelector(
        '[aria-label="Project background effect: None"]',
      ),
    ).not.toBeNull();

    const trigger = document.querySelector<HTMLButtonElement>(
      '[aria-label="Project background effect: None"]',
    )!;
    expect(trigger.className).toContain("bg-transparent");
    expect(trigger.className).not.toContain("bg-background-base");
    await act(async () => trigger.click());
    const dither = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        '[role="listbox"][aria-label="Project background effect"] [role="option"]',
      ),
    ).find((option) => option.textContent?.includes("Dither"))!;
    await act(async () => dither.click());

    expect(trigger.getAttribute("aria-label")).toBe(
      "Project background effect: Dither",
    );
    expect(loadProjectChatBackgroundSettings("/work/alpha")?.effect).toBe(
      "dither",
    );
    expect(loadProjectChatBackgroundSettings("/work/beta")?.effect).toBe(
      "ascii",
    );
  });

  it("previews a project Haze background with its own image and visibility", async () => {
    saveProjectChatBackgroundSettings("/work/alpha", {
      path: "/backgrounds/alpha.png",
      emptyOpacity: 0.35,
      sessionOpacity: 0.55,
      scope: "empty",
      effect: "gradient-blur",
    });
    await act(async () =>
      root.render(
        createElement(ProjectBackgroundDialog, {
          project: "/work/alpha",
          name: "Alpha",
          onClose: vi.fn(),
        }),
      ),
    );

    const empty = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ].find((button) => button.textContent?.startsWith("Empty chat"))!;
    await act(async () => empty.click());

    const preview = document.querySelector<HTMLElement>(
      ".gradient-blur-background",
    )!;
    expect(preview.style.opacity).toBe("0.35");
    expect(preview.style.getPropertyValue("--chat-background-image")).toContain(
      "alpha.png",
    );
    expect(loadProjectChatBackgroundSettings("/work/alpha")?.effect).toBe(
      "gradient-blur",
    );
    expect(
      document.querySelector('[aria-label="Project background effect: Haze"]'),
    ).not.toBeNull();
  });
});
