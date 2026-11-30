// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLocale } from "../../../shared/lib/locale";
import type { AgentModel, ModelSetting } from "../model/models";
import { ModelPicker } from "./ModelPicker";
import { ModelSourceContext, type ModelSource } from "./modelSource";

const effort: ModelSetting = {
  id: "effort",
  label: "Effort",
  kind: "select",
  value: "low",
  options: [
    { value: "low", label: "Low" },
    { value: "high", label: "High" },
  ],
};

const alpha: AgentModel = {
  id: "opencode:alpha",
  harness: "opencode",
  name: "Alpha",
  provider: { id: "provider-a", name: "Provider A" },
};

const beta: AgentModel = {
  id: "opencode:beta",
  harness: "opencode",
  name: "Beta",
  provider: { id: "provider-b", name: "Provider B" },
};

const alphaWithEffort: AgentModel = { ...alpha, settings: [effort] };

let root: Root;
let container: HTMLDivElement;
let onChange: ReturnType<typeof vi.fn>;
let onSettingsChange: ReturnType<typeof vi.fn>;
let onClose: ReturnType<typeof vi.fn>;

function makeSource(models: AgentModel[]): {
  source: ModelSource;
  refresh: ReturnType<typeof vi.fn>;
} {
  const byId = new Map(models.map((model) => [model.id, model]));
  const refresh = vi.fn();
  return {
    refresh,
    source: {
      modelsFor: (harness) =>
        models.filter((model) => model.harness === harness),
      resolve: (harness, id) => {
        void harness;
        return byId.get(id ?? "") ?? models[0]!;
      },
      find: (id) => byId.get(id),
      available: () => true,
      probed: () => false,
      refresh,
    },
  };
}

function render(
  models: AgentModel[],
  options: {
    model?: string;
    values?: Record<string, string>;
    hotkeys?: boolean;
    onClose?: () => void;
  } = {},
) {
  const { source, refresh } = makeSource(models);
  onChange = vi.fn();
  onSettingsChange = vi.fn();
  onClose = vi.fn(options.onClose);
  act(() =>
    root.render(
      <ModelSourceContext.Provider value={source}>
        <ModelPicker
          harness="opencode"
          model={options.model ?? models[0]!.id}
          values={options.values ?? {}}
          hotkeys={options.hotkeys}
          onChange={onChange}
          onSettingsChange={onSettingsChange}
          onClose={onClose}
        />
      </ModelSourceContext.Provider>,
    ),
  );
  return refresh;
}

function trigger(): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>("button")!;
}

function settingsMenu(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    '[role="menu"][aria-label="Model and settings"]',
  );
}

function flyout(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"][aria-label="Models"]');
}

function optionLabels(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')].map(
    (option) => option.textContent?.trim() ?? "",
  );
}

function clickButtonWithText(text: string): void {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) => candidate.textContent?.includes(text),
  );
  expect(button).toBeDefined();
  act(() => button!.click());
}

function openPicker(): void {
  act(() => trigger().click());
}

function openFlyout(): void {
  openPicker();
  const row = [...settingsMenu()!.querySelectorAll<HTMLButtonElement>(
    '[role="menuitem"]',
  )].find((candidate) => candidate.textContent?.includes("Model"));
  expect(row).toBeDefined();
  act(() => row!.click());
  expect(flyout()).not.toBeNull();
}

function type(input: HTMLInputElement, value: string): void {
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function press(target: EventTarget, key: string, init: KeyboardEventInit = {}) {
  act(() =>
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  saveLocale("en");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("ModelPicker", () => {
  it("opens the settings menu and closes it from the trigger", () => {
    render([alpha, beta]);
    expect(settingsMenu()).toBeNull();

    openPicker();
    expect(settingsMenu()).not.toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("true");

    openPicker();
    expect(settingsMenu()).toBeNull();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("filters the model list with the search field", () => {
    render([alpha, beta]);
    openFlyout();

    const input = flyout()!.querySelector<HTMLInputElement>(
      'input[placeholder="Search models"]',
    )!;
    expect(input).not.toBeNull();

    type(input, "Beta");
    expect(optionLabels()).toEqual(["Beta"]);

    type(input, "");
    // The current model is pinned in the Recent section, so it appears twice;
    // Provider B starts collapsed.
    expect(optionLabels()).toEqual(["AlphaProvider A", "Alpha"]);
  });

  it("expands and collapses sections and persists the choice", () => {
    render([alpha, beta]);
    openFlyout();
    expect(optionLabels()).toEqual(["AlphaProvider A", "Alpha"]);

    clickButtonWithText("Provider B");
    expect(optionLabels()).toEqual(["AlphaProvider A", "Alpha", "Beta"]);
    expect(
      JSON.parse(localStorage.getItem("kernelcode.modelPickerSections")!),
    ).toEqual(["__recent__", "provider-a", "provider-b"]);

    clickButtonWithText("Provider B");
    expect(optionLabels()).toEqual(["AlphaProvider A", "Alpha"]);
    expect(
      JSON.parse(localStorage.getItem("kernelcode.modelPickerSections")!),
    ).toEqual(["__recent__", "provider-a"]);
  });

  it("shows the favorites section and persists a new favorite", () => {
    localStorage.setItem(
      "kernelcode.favoriteModels",
      JSON.stringify(["opencode:beta"]),
    );
    render([alpha, beta]);
    openFlyout();

    expect(document.body.textContent).toContain("Favorites");
    const favorite = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Favorite Alpha"]',
    );
    expect(favorite).not.toBeNull();
    act(() => favorite!.click());
    expect(
      JSON.parse(localStorage.getItem("kernelcode.favoriteModels")!),
    ).toEqual(["opencode:beta", "opencode:alpha"]);
  });

  it("opens recently used models from the global hotkey", () => {
    localStorage.setItem(
      "kernelcode.recentModels",
      JSON.stringify([{ harness: "opencode", model: "opencode:beta" }]),
    );
    render([alpha, beta], { hotkeys: true });

    press(window, ".", { code: "Period", ctrlKey: true });

    const recent = document.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Recently used models"]',
    );
    expect(recent).not.toBeNull();
    expect(recent!.textContent).toContain("Beta");
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
  });

  it("opens a setting submenu and applies the chosen option", () => {
    render([alphaWithEffort, beta]);
    openPicker();
    const menu = settingsMenu()!;

    press(menu, "ArrowRight");
    const submenu = document.querySelector<HTMLElement>(
      '[role="menu"][aria-label="Effort"]',
    );
    expect(submenu).not.toBeNull();

    press(menu, "ArrowDown");
    press(menu, "Enter");

    expect(onSettingsChange).toHaveBeenCalledWith({ effort: "high" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(settingsMenu()).toBeNull();
  });

  it("closes the flyout on the first Escape and restores focus through onClose on the second", () => {
    render([alpha, beta], { onClose: () => trigger().focus() });
    openFlyout();

    press(window, "Escape");
    expect(flyout()).toBeNull();
    expect(settingsMenu()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    press(window, "Escape");
    expect(settingsMenu()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(trigger());
  });

  it("picks a model and closes through the focus-return callback", () => {
    render([alpha, beta]);
    openFlyout();
    clickButtonWithText("Provider B");

    const betaOption = [...document.querySelectorAll<HTMLButtonElement>(
      '[role="option"]',
    )].find((option) => option.textContent?.trim() === "Beta")!;
    act(() => betaOption.click());

    expect(onChange).toHaveBeenCalledWith("opencode", "opencode:beta");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(settingsMenu()).toBeNull();
  });
});
