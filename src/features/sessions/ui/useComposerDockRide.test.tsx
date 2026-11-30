// @vitest-environment happy-dom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useComposerDockRide } from "./useComposerDockRide";

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  readonly observed: Element[] = [];
  disconnected = false;
  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element) {
    this.observed.push(target);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  trigger() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

type FakeScroller = HTMLDivElement & {
  listeners: Set<() => void>;
  emitScroll: () => void;
};

function scroller(init: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}): FakeScroller {
  const listeners = new Set<() => void>();
  return {
    ...init,
    isConnected: true,
    listeners,
    addEventListener(type: string, listener: () => void) {
      if (type === "scroll") listeners.add(listener);
    },
    removeEventListener(type: string, listener: () => void) {
      if (type === "scroll") listeners.delete(listener);
    },
    emitScroll() {
      for (const listener of listeners) listener();
    },
  } as unknown as FakeScroller;
}

function Harness({
  scroller,
  composer,
  dockComposer = true,
  agent = false,
}: {
  scroller: HTMLDivElement;
  composer: HTMLDivElement;
  dockComposer?: boolean;
  agent?: boolean;
}) {
  const dockedRef = useRef<HTMLDivElement | null>(composer);
  useComposerDockRide({
    dockComposer,
    agent,
    dockedRef,
    scroller,
    sessionId: "s1",
  });
  return null;
}

let root: Root;
let container: HTMLDivElement;
let height: number;
let composer: HTMLDivElement;
let observer: FakeResizeObserver;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  FakeResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  height = 100;
  composer = {
    get clientHeight() {
      return height;
    },
  } as unknown as HTMLDivElement;
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(input: {
  scroller: HTMLDivElement;
  dockComposer?: boolean;
  agent?: boolean;
}) {
  act(() =>
    root.render(
      <Harness
        scroller={input.scroller}
        composer={composer}
        dockComposer={input.dockComposer}
        agent={input.agent}
      />,
    ),
  );
  observer = FakeResizeObserver.instances[0]!;
}

function resize(next: number) {
  height = next;
  act(() => observer.trigger());
}

describe("useComposerDockRide", () => {
  it("rides a reader above the end down as the composer grows and back as it shrinks", () => {
    const scroll = scroller({
      scrollTop: 100,
      scrollHeight: 1_000,
      clientHeight: 500,
    });
    render({ scroller: scroll });

    resize(150);
    expect(scroll.scrollTop).toBe(150);

    (scroll as unknown as { clientHeight: number }).clientHeight = 550;
    resize(100);
    expect(scroll.scrollTop).toBe(100);
  });

  it("does not ride a reader pinned at the end", () => {
    const scroll = scroller({
      scrollTop: 500,
      scrollHeight: 1_000,
      clientHeight: 500,
    });
    render({ scroller: scroll });

    resize(150);
    expect(scroll.scrollTop).toBe(500);
  });

  it("drops the parked offset when the reader scrolls", () => {
    const scroll = scroller({
      scrollTop: 100,
      scrollHeight: 1_000,
      clientHeight: 500,
    });
    render({ scroller: scroll });

    resize(150);
    expect(scroll.scrollTop).toBe(150);

    scroll.scrollTop = 300;
    act(() => scroll.emitScroll());

    (scroll as unknown as { clientHeight: number }).clientHeight = 550;
    resize(100);
    expect(scroll.scrollTop).toBe(250);
  });

  it("ignores a scroller that left the document", () => {
    const scroll = scroller({
      scrollTop: 100,
      scrollHeight: 1_000,
      clientHeight: 500,
    });
    render({ scroller: scroll });

    (scroll as { isConnected: boolean }).isConnected = false;
    resize(150);
    expect(scroll.scrollTop).toBe(100);
  });

  it("stays inert without a dock or for a Mono", () => {
    const scroll = scroller({
      scrollTop: 100,
      scrollHeight: 1_000,
      clientHeight: 500,
    });
    render({ scroller: scroll, dockComposer: false });
    expect(FakeResizeObserver.instances).toHaveLength(0);
    expect(scroll.listeners.size).toBe(0);

    render({ scroller: scroll, agent: true });
    expect(FakeResizeObserver.instances).toHaveLength(0);
    expect(scroll.listeners.size).toBe(0);
  });

  it("observes the composer and detaches both listeners on unmount", () => {
    const scroll = scroller({
      scrollTop: 100,
      scrollHeight: 1_000,
      clientHeight: 500,
    });
    render({ scroller: scroll });
    expect(observer.observed).toEqual([composer]);
    expect(scroll.listeners.size).toBe(1);
    act(() => root.unmount());
    expect(observer.disconnected).toBe(true);
    expect(scroll.listeners.size).toBe(0);
  });
});
