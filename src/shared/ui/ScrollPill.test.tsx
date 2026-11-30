// @vitest-environment happy-dom
import { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ScrollPill, scrollPillMetrics } from "./ScrollPill";

type HarnessProps = {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
};

function Harness({ clientHeight, scrollHeight, scrollTop }: HarnessProps) {
  const targetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    Object.defineProperty(target, "clientHeight", {
      configurable: true,
      get: () => clientHeight,
    });
    Object.defineProperty(target, "scrollHeight", {
      configurable: true,
      get: () => scrollHeight,
    });
    target.scrollTop = scrollTop;
    target.dispatchEvent(new Event("scroll"));
  }, [clientHeight, scrollHeight, scrollTop]);

  return (
    <div style={{ position: "relative" }}>
      <div
        ref={targetRef}
        data-testid="scroll-target"
        style={{ height: clientHeight, overflowY: "auto" }}
      >
        <div style={{ height: scrollHeight }} />
      </div>
      <ScrollPill targetRef={targetRef} />
    </div>
  );
}

let root: Root;
let container: HTMLDivElement;

function mount(props: HarnessProps) {
  act(() => root.render(<Harness {...props} />));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("ScrollPill", () => {
  it("renders a proportional pill when the target overflows", () => {
    mount({ clientHeight: 400, scrollHeight: 1000, scrollTop: 300 });

    const pill = container.querySelector<HTMLElement>("[data-scroll-pill]");
    expect(pill).not.toBeNull();
    expect(pill!.style.height).toBe("160px");
    expect(pill!.style.top).toBe("120px");
  });

  it("follows the scroll position", () => {
    mount({ clientHeight: 400, scrollHeight: 1000, scrollTop: 0 });
    const target = container.querySelector<HTMLElement>(
      '[data-testid="scroll-target"]',
    )!;
    const pill = container.querySelector<HTMLElement>("[data-scroll-pill]");

    act(() => {
      target.scrollTop = 600;
      target.dispatchEvent(new Event("scroll"));
    });

    expect(pill!.style.top).toBe("240px");
  });

  it("hides when the target does not overflow", () => {
    mount({ clientHeight: 400, scrollHeight: 400, scrollTop: 0 });

    expect(container.querySelector("[data-scroll-pill]")).toBeNull();
  });

  it("appears after content grows past the viewport", () => {
    mount({ clientHeight: 400, scrollHeight: 400, scrollTop: 0 });
    expect(container.querySelector("[data-scroll-pill]")).toBeNull();

    mount({ clientHeight: 400, scrollHeight: 900, scrollTop: 0 });
    expect(container.querySelector("[data-scroll-pill]")).not.toBeNull();
  });

  it("clamps overscroll and non-overflowing targets", () => {
    expect(scrollPillMetrics(400, 1000, 10_000, 24).top).toBe(240);
    expect(scrollPillMetrics(400, 400, 0, 24).visible).toBe(false);
    expect(scrollPillMetrics(0, 1000, 0, 24).visible).toBe(false);
  });

  it("keeps a minimum thumb height without exceeding the viewport", () => {
    mount({ clientHeight: 400, scrollHeight: 10_000, scrollTop: 0 });
    expect(
      container.querySelector<HTMLElement>("[data-scroll-pill]")!.style.height,
    ).toBe("24px");

    mount({ clientHeight: 20, scrollHeight: 100, scrollTop: 0 });
    expect(
      container.querySelector<HTMLElement>("[data-scroll-pill]")!.style.height,
    ).toBe("20px");
  });
});
