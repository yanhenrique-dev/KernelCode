// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CollapsibleGroup, Row, Segmented, Select, Toggle } from "./controls";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  delete document.documentElement.dataset.effects;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CollapsibleGroup", () => {
  it("points the trigger at the panel it toggles", async () => {
    await act(async () =>
      root.render(
        createElement(CollapsibleGroup, { title: "Advanced", children: "Body" }),
      ),
    );
    const trigger = container.querySelector<HTMLButtonElement>(
      "button[aria-expanded]",
    )!;
    const panel = document.getElementById(
      trigger.getAttribute("aria-controls")!,
    );
    expect(panel).not.toBeNull();
    expect(panel!.hidden).toBe(true);

    await act(async () => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(panel!.hidden).toBe(false);
  });
});

describe("Row", () => {
  it("only describes controls when the row has a description", async () => {
    const toggle = () =>
      createElement(Toggle, {
        label: "Sounds",
        on: false,
        onChange: () => {},
      });

    await act(async () =>
      root.render(createElement(Row, { label: "Sounds", children: toggle() })),
    );
    expect(
      container.querySelector('[role="switch"]')!.hasAttribute("aria-describedby"),
    ).toBe(false);

    await act(async () =>
      root.render(
        createElement(Row, {
          label: "Sounds",
          description: "Play a cue when work finishes.",
          children: toggle(),
        }),
      ),
    );
    const describedBy = container
      .querySelector('[role="switch"]')!
      .getAttribute("aria-describedby");
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy!)).not.toBeNull();
  });

  it("uses the sliding highlight instead of per-row pills and native titles", async () => {
    await act(async () =>
      root.render(
        createElement(Select, {
          label: "Language",
          value: "en",
          options: [
            { value: "system", label: "Automatic" },
            { value: "en", label: "English" },
            { value: "pt-BR", label: "Portuguese" },
          ],
          onChange: () => {},
        }),
      ),
    );
    const trigger = container.querySelector<HTMLButtonElement>(
      "button[aria-haspopup='listbox']",
    )!;
    await act(async () => trigger.click());

    expect(document.querySelector("[data-menu-highlight-pill]")).not.toBeNull();
    const options = document.querySelectorAll("[role='option']");
    expect(options).toHaveLength(3);
    expect(options[0]!.getAttribute("title")).toBeNull();
    expect(options[2]!.getAttribute("data-menu-row")).toBe("2");
  });

  it("keeps a focus ring on the select trigger", async () => {
    await act(async () =>
      root.render(
        createElement(Select, {
          label: "Theme",
          value: "system",
          options: [{ value: "system", label: "System" }],
          onChange: () => {},
        }),
      ),
    );
    expect(
      container.querySelector("button")!.className,
    ).toContain("focus-visible:outline-accent");
  });
});

const SEGMENTS: { value: string; label: string }[] = [
  { value: "full", label: "Full" },
  { value: "chat", label: "Chat" },
  { value: "reduced", label: "Reduced" },
];

let pillLeft = 2;
let pillWidth = 96;

/** jsdom has no layout: give the group and its radios measurable boxes. */
function stubSegmentedLayout() {
  pillLeft = 2;
  pillWidth = 96;
  const rect = (left: number, width: number) =>
    ({
      left,
      top: 0,
      right: left + width,
      bottom: 24,
      width,
      height: 24,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      if (this.getAttribute("role") === "radiogroup") return rect(0, 300);
      if (this.getAttribute("role") === "radio") {
        const radios = Array.from(
          this.closest('[role="radiogroup"]')?.querySelectorAll('[role="radio"]') ??
            [],
        );
        return rect(pillLeft + radios.indexOf(this) * 100, pillWidth);
      }
      return rect(0, 0);
    },
  );
}

function renderedPill() {
  return container.querySelector<HTMLSpanElement>("[data-segmented-pill]")!;
}

describe("Segmented", () => {
  it("moves focus with the arrow-key selection", async () => {
    const onChange = vi.fn();
    await act(async () =>
      root.render(
        createElement(Segmented, {
          label: "Layout",
          value: "full",
          options: [
            { value: "full", label: "Full" },
            { value: "chat", label: "Chat" },
          ],
          onChange,
        }),
      ),
    );
    const group = container.querySelector<HTMLDivElement>('[role="radiogroup"]')!;
    await act(async () => {
      group.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
    });
    expect(onChange).toHaveBeenCalledWith("chat");
    const radios = container.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(document.activeElement).toBe(radios[1]);
    expect(radios[1]!.getAttribute("aria-checked")).toBe("false");
  });

  it("moves the pill with the selection and stays put on hover", async () => {
    stubSegmentedLayout();
    const render = (value: string) =>
      createElement(Segmented, {
        label: "Layout",
        value,
        options: SEGMENTS,
        onChange: () => {},
      });
    await act(async () => root.render(render("full")));
    expect(renderedPill().getAttribute("aria-hidden")).toBe("true");
    expect(renderedPill().style.transform).toBe("translate3d(2px, 0, 0)");
    expect(renderedPill().style.width).toBe("96px");
    expect(renderedPill().className).toContain("transition-[transform,width]");

    const hovered = container.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1]!;
    await act(async () => {
      hovered.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(renderedPill().style.transform).toBe("translate3d(2px, 0, 0)");

    await act(async () => root.render(render("reduced")));
    expect(renderedPill().style.transform).toBe("translate3d(202px, 0, 0)");
  });

  it("moves the pill with arrow keys", async () => {
    stubSegmentedLayout();
    function Controlled() {
      const [value, setValue] = useState("full");
      return createElement(Segmented, {
        label: "Layout",
        value,
        options: SEGMENTS,
        onChange: setValue,
      });
    }
    await act(async () => root.render(createElement(Controlled)));
    expect(renderedPill().style.transform).toBe("translate3d(2px, 0, 0)");

    const group = container.querySelector<HTMLDivElement>('[role="radiogroup"]')!;
    await act(async () => {
      group.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
    });
    expect(renderedPill().style.transform).toBe("translate3d(102px, 0, 0)");
  });

  it("keeps the pill aligned after a resize", async () => {
    let notify = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    stubSegmentedLayout();
    await act(async () =>
      root.render(
        createElement(Segmented, {
          label: "Layout",
          value: "chat",
          options: SEGMENTS,
          onChange: () => {},
        }),
      ),
    );
    expect(renderedPill().style.transform).toBe("translate3d(102px, 0, 0)");

    pillLeft = 20;
    pillWidth = 80;
    await act(async () => notify());
    expect(renderedPill().style.transform).toBe("translate3d(120px, 0, 0)");
    expect(renderedPill().style.width).toBe("80px");
  });

  it("skips the transition when motion is reduced", async () => {
    stubSegmentedLayout();
    document.documentElement.dataset.effects = "reduced";
    await act(async () =>
      root.render(
        createElement(Segmented, {
          label: "Layout",
          value: "full",
          options: SEGMENTS,
          onChange: () => {},
        }),
      ),
    );
    expect(renderedPill().style.transition).toBe("none");
  });
});

describe("Toggle", () => {
  it("keeps a visible focus ring", async () => {
    await act(async () =>
      root.render(
        createElement(Toggle, {
          label: "Sounds",
          on: false,
          onChange: () => {},
        }),
      ),
    );
    expect(container.querySelector('[role="switch"]')!.className).toContain(
      "focus-visible:outline-accent",
    );
  });
});
