// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { AgentTranscript } from "./AgentTranscript";

let container: HTMLDivElement;
let root: Root;
let observers: Array<{
  targets: Element[];
  resize: (entries?: unknown[]) => void;
}>;
let clock = 0;

const blocks: Block[] = [
  { id: "user", role: "user", text: "Explain auth" },
  { id: "reply", role: "assistant", text: "One", streaming: true },
];

beforeEach(() => {
  observers = [];
  clock = 0;
  vi.useFakeTimers();
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      targets: Element[] = [];
      constructor(readonly resize: (entries?: unknown[]) => void) {
        observers.push(this);
      }
      observe(target: Element) {
        this.targets.push(target);
      }
      disconnect() {
        this.targets = [];
      }
    },
  );
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(
    () => ({ cancel: vi.fn() }) as unknown as Animation,
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mount({ bottomAligned = false } = {}) {
  const showJump = vi.fn();
  act(() =>
    root.render(
      createElement(AgentTranscript, {
        blocks,
        busy: true,
        bottomAligned,
        onJumpToBottomChange: showJump,
      }),
    ),
  );
  const scroller =
    container.querySelector<HTMLDivElement>(".agent-transcript")!;
  const geometry = { height: 1000, viewport: 400, top: 0 };
  Object.defineProperties(scroller, {
    scrollHeight: { get: () => geometry.height },
    clientHeight: { get: () => geometry.viewport },
    scrollTop: {
      get: () => geometry.top,
      set: (value: number) => {
        geometry.top = Math.max(
          0,
          Math.min(value, geometry.height - geometry.viewport),
        );
      },
    },
  });
  const observer = observers.find((item) => item.targets.includes(scroller))!;
  act(() => observer.resize());
  expect(geometry.top).toBe(600);
  return { scroller, geometry, observer, showJump };
}

async function rest(ms = 250) {
  clock += ms;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function scrollTo(
  scroller: HTMLDivElement,
  geometry: { top: number },
  top: number,
) {
  act(() => {
    geometry.top = top;
    scroller.dispatchEvent(new Event("scroll"));
  });
}

function resize(
  observer: { resize: (entries?: unknown[]) => void },
  geometry: { top: number },
) {
  act(() => observer.resize());
  return geometry.top;
}

describe("jump to latest at the bottom", () => {
  it("stays hidden after a click on empty scroller space at the end", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() => {
      scroller.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          pointerType: "mouse",
        }),
      );
      document.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerType: "mouse",
        }),
      );
    });
    await rest();
    expect(showJump).not.toHaveBeenCalledWith(true);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(640);
  });

  it("stays hidden after a one-pixel wheel tick that moves nothing", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() =>
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -1 })),
    );
    expect(geometry.top).toBe(600);
    await rest();
    expect(showJump).not.toHaveBeenCalledWith(true);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(640);
  });

  it("stays hidden after ArrowUp on a control that cannot scroll", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    const button = document.createElement("button");
    scroller.append(button);
    act(() =>
      button.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
      ),
    );
    await rest();
    expect(showJump).not.toHaveBeenCalledWith(true);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(640);
  });

  it("stays hidden after a tap at the end", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    const touch = (type: string, clientY = 100) => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, "touches", {
        value: [{ clientY }],
      });
      return event;
    };
    act(() => scroller.dispatchEvent(touch("touchstart")));
    await rest(160);
    act(() => scroller.dispatchEvent(touch("touchend")));
    await rest(250);
    expect(showJump).not.toHaveBeenCalledWith(true);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(640);
  });

  it("resumes when shrinking content clamps a paused reader to the end", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() => {
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
      geometry.top = 300;
      scroller.dispatchEvent(new Event("scroll"));
    });
    expect(showJump).toHaveBeenLastCalledWith(true);

    geometry.height = 700;
    scrollTo(scroller, geometry, 300);
    act(() => observer.resize());
    await rest();
    expect(showJump).toHaveBeenLastCalledWith(false);

    geometry.height = 780;
    expect(resize(observer, geometry)).toBe(380);
  });

  it("treats 1.2px as the end", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() => {
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
      geometry.top = 598.8;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await rest();
    expect(showJump).toHaveBeenLastCalledWith(false);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(640);
  });

  it("keeps 2px as manual scrolling", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() => {
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
      geometry.top = 598;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await rest(500);
    expect(showJump).toHaveBeenLastCalledWith(true);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(598);
  });
});

describe("deliberate scrolling still pauses", () => {
  it("keeps the button after scrolling more than the tolerance", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() => {
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
      geometry.top = 590;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await rest(500);
    expect(showJump).toHaveBeenLastCalledWith(true);
    expect(geometry.top).toBe(590);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(590);
  });

  it("does not pull the reader back during a pointer gesture", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() => {
      scroller.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          pointerType: "mouse",
        }),
      );
      geometry.top = 590;
      scroller.dispatchEvent(new Event("scroll"));
      geometry.top = 592;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await rest(500);
    expect(geometry.top).toBe(592);
    expect(showJump).toHaveBeenLastCalledWith(true);

    act(() =>
      document.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          pointerType: "mouse",
        }),
      ),
    );
    await rest(500);
    expect(geometry.top).toBe(592);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(592);
  });

  it("resumes when a downward scroll reaches the exact end", async () => {
    const { scroller, geometry, observer, showJump } = mount();
    act(() => {
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
      geometry.top = 590;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await rest(500);
    expect(showJump).toHaveBeenLastCalledWith(true);
    scrollTo(scroller, geometry, 600);
    expect(showJump).toHaveBeenLastCalledWith(false);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(640);
  });

  it("keeps 2px visible in a Mono", async () => {
    const { scroller, geometry, observer, showJump } = mount({
      bottomAligned: true,
    });
    act(() => {
      scroller.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }));
      geometry.top = 598;
      scroller.dispatchEvent(new Event("scroll"));
    });
    act(() => observer.resize());
    await rest(500);
    expect(showJump).toHaveBeenLastCalledWith(true);
    geometry.height += 40;
    expect(resize(observer, geometry)).toBe(598);
  });
});
