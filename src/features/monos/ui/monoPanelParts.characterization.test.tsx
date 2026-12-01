// @vitest-environment happy-dom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROJECT_MASCOTS } from "../../projects/model/projectMascots";
import { Sparkles } from "../../../shared/ui/icons";
import { MONO_COLORS } from "../model/mono";

const { playCue, saveMonoFile } = vi.hoisted(() => ({
  playCue: vi.fn(),
  saveMonoFile: vi.fn(),
}));

vi.mock("../../settings/model/sounds", () => ({ playCue }));
vi.mock("../model/monoFiles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveMonoFile,
}));

import { MonoFileConflict } from "../model/monoFiles";
import {
  AutoTextarea,
  ColorPicker,
  Empty,
  EmptyState,
  FileField,
  Hint,
  MascotPicker,
  MemoryGauge,
  PageHeader,
  Property,
  Section,
  SwitchRow,
} from "./monoPanelParts";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  playCue.mockClear();
  saveMonoFile.mockReset().mockResolvedValue("next-hash");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(element: ReactElement) {
  act(() => root.render(element));
}

describe("monoPanelParts layout primitives", () => {
  it("keeps the page header structure with and without a back action", () => {
    const onBack = vi.fn();
    render(
      createElement(PageHeader, {
        title: "Soul",
        onBack,
        children: createElement("span", null, "Actions"),
      }),
    );

    const header = container.querySelector("header")!;
    expect(header.getAttribute("data-tauri-drag-region")).toBe("deep");
    expect(header.className).toContain("h-10");
    expect(header.className).toContain("pl-2");
    expect(header.querySelector("h3")?.textContent).toBe("Soul");
    expect(header.textContent).toContain("Actions");

    const back = header.querySelector<HTMLButtonElement>(
      'button[aria-label="Back"]',
    )!;
    act(() => back.click());
    expect(onBack).toHaveBeenCalledOnce();

    render(createElement(PageHeader, { title: "Memory" }));
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("header")?.className).toContain("pl-4");
  });

  it("renders sections, properties, hints, empty copy and empty states", () => {
    render(
      createElement(
        "div",
        null,
        createElement(Section, {
          title: "Facts",
          action: createElement("span", null, "Edit"),
          children: createElement(
            "dl",
            null,
            createElement(Property, {
              label: "Name",
              children: "KernelCode",
            }),
          ),
        }),
        createElement(Hint, { children: "Only the first lines load" }),
        createElement(Empty, { children: "Nothing here" }),
        createElement(EmptyState, {
          icon: Sparkles,
          children: "No sessions yet",
        }),
      ),
    );

    expect(container.querySelector("section")?.className).toContain(
      "border-t border-stroke",
    );
    expect(container.querySelector("h4")?.textContent).toBe("Facts");
    expect(container.querySelector("dt")?.textContent).toBe("Name");
    expect(container.querySelector("dd")?.textContent).toBe("KernelCode");
    expect(container.textContent).toContain("Only the first lines load");
    expect(container.textContent).toContain("Nothing here");
    expect(container.textContent).toContain("No sessions yet");
    expect(
      container.querySelector("svg[aria-hidden='true']"),
    ).not.toBeNull();
  });

  it("toggles SwitchRow and plays the switch cue", () => {
    const onChange = vi.fn();
    render(
      createElement(SwitchRow, {
        label: "Memory",
        description: "Carry facts across conversations",
        on: false,
        onChange,
      }),
    );

    expect(container.firstElementChild?.getAttribute("title")).toBe(
      "Carry facts across conversations",
    );
    expect(container.textContent).toContain("Memory");
    expect(container.textContent).toContain("Carry facts across conversations");
    const control = container.querySelector<HTMLButtonElement>(
      '[role="switch"]',
    )!;
    expect(control.getAttribute("aria-label")).toBe("Memory");
    expect(control.getAttribute("aria-checked")).toBe("false");
    act(() => control.click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(playCue).toHaveBeenCalledExactlyOnceWith("switch");
  });

  it("grows AutoTextarea to its content, capped by maxHeight", () => {
    render(
      createElement(AutoTextarea, {
        value: "one",
        maxHeight: 120,
        readOnly: true,
        "aria-label": "Note",
      }),
    );
    const textarea = container.querySelector("textarea")!;
    Object.defineProperty(textarea, "scrollHeight", {
      configurable: true,
      value: 300,
    });
    render(
      createElement(AutoTextarea, {
        value: "one\ntwo",
        maxHeight: 120,
        readOnly: true,
        "aria-label": "Note",
      }),
    );
    expect(textarea.style.height).toBe("120px");
    expect(textarea.style.overflowY).toBe("auto");

    Object.defineProperty(textarea, "scrollHeight", {
      configurable: true,
      value: 40,
    });
    render(
      createElement(AutoTextarea, {
        value: "one",
        maxHeight: 120,
        readOnly: true,
        "aria-label": "Note",
      }),
    );
    expect(textarea.style.height).toBe("40px");
    expect(textarea.style.overflowY).toBe("hidden");
  });
});

describe("monoPanelParts pickers", () => {
  it("exposes every mascot as a radio and reports the picked one", () => {
    const current = PROJECT_MASCOTS[1].name;
    const onPick = vi.fn();
    render(
      createElement(MascotPicker, {
        current,
        color: MONO_COLORS[0],
        onPick,
      }),
    );

    const group = container.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute("aria-label")).toBe("Mascot");
    const radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios).toHaveLength(PROJECT_MASCOTS.length);
    expect(radios[1].getAttribute("aria-checked")).toBe("true");
    expect(radios[0].getAttribute("aria-checked")).toBe("false");
    expect(radios[0].getAttribute("aria-label")).toBe(PROJECT_MASCOTS[0].name);
    act(() => radios[0].click());
    expect(onPick).toHaveBeenCalledExactlyOnceWith(PROJECT_MASCOTS[0].name);
  });

  it("shows the palette with the current preset selected and reports a pick", () => {
    const onPick = vi.fn();
    render(
      createElement(ColorPicker, {
        current: MONO_COLORS[2],
        onPick,
      }),
    );

    const group = container.querySelector('[role="group"]')!;
    expect(group.getAttribute("aria-label")).toBe("Color");
    const presets = [...group.querySelectorAll<HTMLButtonElement>("button")];
    expect(presets).toHaveLength(MONO_COLORS.length + 1);
    expect(presets[2].getAttribute("aria-pressed")).toBe("true");
    expect(presets[0].getAttribute("aria-pressed")).toBe("false");
    expect(
      presets.at(-1)?.getAttribute("aria-label"),
    ).toBe("Custom color");
    expect(presets.at(-1)?.getAttribute("aria-expanded")).toBe("false");

    act(() => presets[0].click());
    expect(onPick).toHaveBeenCalledExactlyOnceWith(MONO_COLORS[0]);
  });
});

describe("monoPanelParts agent files", () => {
  it("saves FileField on blur against the version it opened", async () => {
    render(
      createElement(FileField, {
        monoId: "mono-1",
        file: "soul",
        value: "old",
        hash: "hash-1",
        label: "Soul",
        author: "Nick",
        placeholder: "Write the soul",
      }),
    );

    const textarea = container.querySelector("textarea")!;
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(textarea, "new");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      textarea.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });

    expect(saveMonoFile).toHaveBeenCalledExactlyOnceWith(
      "mono-1",
      "soul",
      "new",
      "hash-1",
    );
  });

  it("offers both sides of a FileField conflict and keeps the local draft", async () => {
    saveMonoFile
      .mockRejectedValueOnce(new MonoFileConflict())
      .mockResolvedValueOnce("hash-2");
    render(
      createElement(FileField, {
        monoId: "mono-1",
        file: "memory",
        value: "their text",
        hash: "hash-1",
        label: "Memory",
        author: "Nick",
        placeholder: "Write the memory",
      }),
    );

    const textarea = container.querySelector("textarea")!;
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!.call(textarea, "my text");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      textarea.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });

    expect(container.textContent).toContain(
      "Nick changed this while you were editing.",
    );
    const keepMine = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Keep mine",
    )!;
    await act(async () => keepMine.click());
    expect(saveMonoFile).toHaveBeenLastCalledWith(
      "mono-1",
      "memory",
      "my text",
      undefined,
    );
  });

  it("reports memory lines and marks a dropped budget", () => {
    render(createElement(MemoryGauge, { memory: "one\ntwo\nthree" }));
    expect(container.textContent).toContain("3 / 200 lines");

    const long = Array.from({ length: 201 }, () => "fact").join("\n");
    render(createElement(MemoryGauge, { memory: long }));
    expect(container.textContent).toContain("1 lines not loading");
    expect(
      container.querySelector('[class*="bg-red-500/70"]'),
    ).not.toBeNull();
  });
});
