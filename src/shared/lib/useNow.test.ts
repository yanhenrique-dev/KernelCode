// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNow } from "./useNow";

const start = new Date("2026-01-01T00:00:00Z").getTime();
const hiddenDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, "hidden");

function installHidden(get: () => boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get,
  });
}

function Probe({ enabled = true }: { enabled?: boolean }) {
  const now = useNow(1000, enabled);
  return createElement("span", null, String(now - start));
}

let container: HTMLDivElement;
let root: Root;

function mount(enabled = true) {
  act(() => {
    root.render(createElement(Probe, { enabled }));
  });
}

function shown() {
  return container.textContent;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.setSystemTime(start);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  if (hiddenDescriptor) {
    Object.defineProperty(document, "hidden", hiddenDescriptor);
  } else {
    delete (document as { hidden?: boolean }).hidden;
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useNow", () => {
  it("ticks every interval while the window is focused", () => {
    installHidden(() => false);
    mount();
    expect(shown()).toBe("0");

    act(() => vi.advanceTimersByTime(1000));
    expect(shown()).toBe("1000");

    act(() => vi.advanceTimersByTime(2000));
    expect(shown()).toBe("3000");
  });

  it("stops on blur and catches up on focus", () => {
    installHidden(() => false);
    mount();
    act(() => vi.advanceTimersByTime(1000));
    expect(shown()).toBe("1000");

    act(() => window.dispatchEvent(new Event("blur")));
    act(() => vi.advanceTimersByTime(10_000));
    expect(shown()).toBe("1000");

    act(() => window.dispatchEvent(new Event("focus")));
    expect(shown()).toBe("11000");

    act(() => vi.advanceTimersByTime(1000));
    expect(shown()).toBe("12000");
  });

  it("stops while the document is hidden", () => {
    let hidden = false;
    installHidden(() => hidden);
    mount();
    act(() => vi.advanceTimersByTime(1000));
    expect(shown()).toBe("1000");

    hidden = true;
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => vi.advanceTimersByTime(10_000));
    expect(shown()).toBe("1000");

    hidden = false;
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(shown()).toBe("11000");
  });

  it("does not tick while disabled and resumes when enabled", () => {
    installHidden(() => false);
    mount(false);
    act(() => vi.advanceTimersByTime(5000));
    expect(shown()).toBe("0");

    mount(true);
    expect(shown()).toBe("5000");

    act(() => vi.advanceTimersByTime(1000));
    expect(shown()).toBe("6000");
  });
});
