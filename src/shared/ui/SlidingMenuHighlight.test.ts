// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { SlidingMenuHighlight } from "./SlidingMenuHighlight";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LABELS = [
  "Low",
  "Média",
  "High",
  "Extra alta",
  "Max",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
];

function listElement(): HTMLDivElement {
  return host.querySelector<HTMLDivElement>("[data-menu-list]")!;
}

function rect(top: number, height: number): DOMRect {
  return {
    top,
    left: 0,
    width: 200,
    height,
    bottom: top + height,
    right: 200,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

/**
 * happy-dom has no layout, so the list and its rows report rects. `tops` are
 * content offsets; the scroll offset is added to the visual rect exactly as a
 * real scroll container would.
 */
function stubLayout(
  tops: number[],
  {
    height = 32,
    listTop = 100,
    scrollTop = 0,
  }: { height?: number; listTop?: number; scrollTop?: number } = {},
) {
  const list = listElement();
  list.scrollTop = scrollTop;
  Object.defineProperty(list, "getBoundingClientRect", {
    configurable: true,
    value: () => rect(listTop, 400),
  });
  const rows = [...list.querySelectorAll<HTMLElement>("[data-menu-row]")];
  rows.forEach((row, index) => {
    Object.defineProperty(row, "getBoundingClientRect", {
      configurable: true,
      value: () => rect(listTop + tops[index] - scrollTop, height),
    });
  });
}

function Harness({
  active,
  revision = 0,
}: {
  active: string | null;
  revision?: number;
}) {
  const [list, setList] = useState<HTMLDivElement | null>(null);
  return createElement(
    "div",
    { "data-revision": revision },
    createElement(
      "div",
      { ref: setList, "data-menu-list": "" },
      createElement(SlidingMenuHighlight, { activeKey: active, container: list }),
      LABELS.map((label, index) =>
        createElement(
          "button",
          {
            key: label,
            type: "button",
            "data-menu-row": String(index),
          },
          label,
        ),
      ),
    ),
  );
}

function QuotedHarness({ revision = 0 }: { revision?: number }) {
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const key = 'a"b';
  return createElement(
    "div",
    { ref: setList, "data-menu-list": "", "data-revision": revision },
    createElement(SlidingMenuHighlight, { activeKey: key, container: list }),
    createElement("button", { type: "button", "data-menu-row": key }, "quoted"),
  );
}

function pill(): HTMLElement {
  return host.querySelector<HTMLElement>("[data-menu-highlight-pill]")!;
}

/** The Y translation the pill carries (`translate3d(0, Npx, 0)`). */
function pillY(el: HTMLElement = pill()): number {
  const match = el.style.transform.match(/-?\d+(\.\d+)?px/g);
  return match ? Number(match[0].replace("px", "")) : NaN;
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

describe("SlidingMenuHighlight", () => {
  it("draws no pill without an active row", async () => {
    act(() => root.render(createElement(Harness, { active: null })));
    await flush();

    expect(host.querySelector("[data-menu-highlight-pill]")).toBeNull();
  });

  it("sits on the active row, compensating for scroll", async () => {
    act(() => root.render(createElement(Harness, { active: "2" })));
    await flush();
    stubLayout([0, 32, 64, 96, 128], { scrollTop: 12 });

    act(() => root.render(createElement(Harness, { active: "3" })));
    await flush();

    expect(pill()).not.toBeNull();
    expect(pillY()).toBe(96);
    expect(pill().style.height).toBe("32px");
    expect(pill().style.opacity).toBe("1");
  });

  it("fades out in place and comes back on the same node", async () => {
    act(() => root.render(createElement(Harness, { active: "2" })));
    await flush();
    stubLayout([0, 32, 64, 96, 128]);
    act(() => root.render(createElement(Harness, { active: "2", revision: 1 })));
    await flush();

    const node = pill();
    act(() =>
      root.render(createElement(Harness, { active: null, revision: 2 })),
    );
    await flush();

    expect(host.querySelector("[data-menu-highlight-pill]")).toBe(node);
    expect(node.style.opacity).toBe("0");
    expect(pillY(node)).toBe(64);

    act(() =>
      root.render(createElement(Harness, { active: "2", revision: 3 })),
    );
    await flush();

    expect(host.querySelector("[data-menu-highlight-pill]")).toBe(node);
    expect(node.style.opacity).toBe("1");
  });

  it("reappears on a new row without sliding from the old one", async () => {
    act(() => root.render(createElement(Harness, { active: "2" })));
    await flush();
    stubLayout([0, 32, 64, 96, 128]);
    act(() => root.render(createElement(Harness, { active: "2", revision: 1 })));
    await flush();

    act(() =>
      root.render(createElement(Harness, { active: null, revision: 2 })),
    );
    await flush();

    act(() =>
      root.render(createElement(Harness, { active: "4", revision: 3 })),
    );
    await flush();

    expect(pill().dataset.motion).toBe("instant");
    expect(pill().style.opacity).toBe("1");
    expect(pillY()).toBe(128);
  });

  it("re-measures when the layout moves under the same key", async () => {
    act(() => root.render(createElement(Harness, { active: "2" })));
    await flush();
    stubLayout([0, 32, 64, 96, 128]);
    act(() => root.render(createElement(Harness, { active: "2", revision: 1 })));
    await flush();
    expect(pillY()).toBe(64);

    // Same rows, same key, 40px lower: the parent commit must re-measure.
    stubLayout([40, 72, 104, 136, 168]);
    act(() => root.render(createElement(Harness, { active: "2", revision: 2 })));
    await flush();

    expect(pillY()).toBe(104);
  });

  it("finds a row whose key contains a quote", async () => {
    act(() => root.render(createElement(QuotedHarness)));
    await flush();
    stubLayout([0]);
    act(() => root.render(createElement(QuotedHarness, { revision: 1 })));
    await flush();

    expect(pill()).not.toBeNull();
    expect(pillY()).toBe(0);
    expect(pill().style.height).toBe("32px");
  });

  it("steps at 150 ms and scales with distance", async () => {
    act(() => root.render(createElement(Harness, { active: "0" })));
    await flush();
    stubLayout([0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352]);

    act(() => root.render(createElement(Harness, { active: "1", revision: 1 })));
    await flush();
    expect(pill().dataset.motion).toBe("move");
    expect(pill().style.getPropertyValue("--menu-pill-duration")).toBe("150ms");

    act(() => root.render(createElement(Harness, { active: "2", revision: 2 })));
    await flush();
    expect(pill().style.getPropertyValue("--menu-pill-duration")).toBe("150ms");

    act(() => root.render(createElement(Harness, { active: "4", revision: 3 })));
    await flush();
    expect(pill().style.getPropertyValue("--menu-pill-duration")).toBe("176ms");
  });

  it("teleports long jumps and animates the next step", async () => {
    act(() => root.render(createElement(Harness, { active: "0" })));
    await flush();
    stubLayout([0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352]);

    act(() =>
      root.render(createElement(Harness, { active: "10", revision: 1 })),
    );
    await act(async () => {});

    expect(pillY()).toBe(320);
    expect(pill().dataset.motion).toBe("instant");
    expect(pill().style.getPropertyValue("--menu-pill-duration")).toBe("280ms");

    act(() =>
      root.render(createElement(Harness, { active: "8", revision: 2 })),
    );
    await flush();

    expect(pillY()).toBe(256);
    expect(pill().dataset.motion).toBe("move");
  });
});
