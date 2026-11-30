// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIST_PAGE_SIZE } from "../../shared/lib/listWindow";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import { useSidebarListEffects } from "./useSidebarListEffects";

type Options = Parameters<typeof useSidebarListEffects>[0];

let root: Root;
let container: HTMLDivElement;

function makeOptions(overrides: Partial<Options> = {}) {
  const defaults = {
    sessionListKey: "all",
    tab: "sessions" as SidebarTabId,
    hasMoreSessions: false,
    shownUngroupedCount: 0,
    sessionsScrollRef: { current: null },
    loadMoreRef: { current: null },
    setSessionListLimit: vi.fn(),
    setFilterMenu: vi.fn(),
    setSearchQuery: vi.fn(),
  } satisfies Options;
  return Object.assign(defaults, overrides);
}

function mount(options: Options) {
  let current = options;
  function Probe() {
    useSidebarListEffects(current);
    return null;
  }
  const render = () => act(() => root.render(createElement(Probe)));
  render();
  return {
    rerender: (next: Options) => {
      current = next;
      render();
    },
  };
}

function applyLastUpdate(
  setter: Options["setSessionListLimit"],
  previous: number,
) {
  const value = vi.mocked(setter).mock.calls.at(-1)?.[0];
  return typeof value === "function" ? value(previous) : value;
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
  vi.clearAllMocks();
});

describe("useSidebarListEffects", () => {
  it("resets the page and scroll position when filters change", () => {
    const scroller = { scrollTop: 120 } as HTMLDivElement;
    const options = makeOptions({
      sessionListKey: "query",
      sessionsScrollRef: { current: scroller },
    });

    mount(options);

    expect(options.setSessionListLimit).toHaveBeenCalledWith(LIST_PAGE_SIZE);
    expect(scroller.scrollTop).toBe(0);
  });

  it("loads the next page when the sentinel intersects", () => {
    let intersection: ((entries: IntersectionObserverEntry[]) => void) | null =
      null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          intersection = (entries) =>
            callback(entries, this as unknown as IntersectionObserver);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const options = makeOptions({
      hasMoreSessions: true,
      shownUngroupedCount: 20,
      sessionsScrollRef: { current: {} as HTMLDivElement },
      loadMoreRef: { current: {} as HTMLLIElement },
    });

    mount(options);
    act(() => {
      intersection?.([
        { isIntersecting: true } as IntersectionObserverEntry,
      ]);
    });

    expect(applyLastUpdate(options.setSessionListLimit, 20)).toBe(
      20 + LIST_PAGE_SIZE,
    );
  });

  it("clears the filter menu and search when leaving sessions", () => {
    const options = makeOptions();
    const harness = mount(options);

    harness.rerender({ ...options, tab: "files" });

    expect(options.setFilterMenu).toHaveBeenCalledWith(null);
    expect(options.setSearchQuery).toHaveBeenCalledWith("");
  });
});
