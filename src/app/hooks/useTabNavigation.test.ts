// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import {
  emptyTabVisitHistory,
  recordTabVisit,
  type TabVisitHistory,
} from "../../features/workspace/model/tabVisitHistory";
import { useTabNavigation, type TabNavigationDeps } from "./useTabNavigation";

type Api = ReturnType<typeof useTabNavigation>;

let root: Root;
let container: HTMLDivElement;

function tab(id: string): WorkspaceTab {
  return { id } as WorkspaceTab;
}

function mount(
  options: {
    deck?: string[];
    active?: string;
    open?: string[];
    history?: TabVisitHistory;
    mono?: string | null;
  } = {},
) {
  const deck = (options.deck ?? ["a", "b", "c"]).map(tab);
  const active = options.active ?? "a";
  const open = (options.open ?? ["a", "b", "c"]).map(tab);
  const tabsRef = { current: open };
  const activeTabIdRef = { current: active };
  const tabVisitRef = {
    current: options.history ?? emptyTabVisitHistory(active),
  };
  const tabVisitFromHistoryRef = { current: false };
  const monoViewIdRef = { current: options.mono ?? null };
  const activateTab = vi.fn();
  const commitTabVisit = vi.fn();
  let api: Api | undefined;

  const deps: TabNavigationDeps = {
    view: { monoViewIdRef },
    tabs: { tabsRef, activeTabId: active, activeTabIdRef, deckProjectTabs: deck },
    history: { tabVisitRef, tabVisitFromHistoryRef, commitTabVisit },
    activateTab,
  };

  function Probe() {
    api = useTabNavigation(deps);
    return null;
  }
  act(() => root.render(createElement(Probe)));

  return {
    get api() {
      if (!api) throw new Error("hook did not render");
      return api;
    },
    activateTab,
    commitTabVisit,
    tabVisitFromHistoryRef,
    tabVisitRef,
  };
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

describe("useTabNavigation deck", () => {
  it("cycles to the next tab and wraps at the end", () => {
    const first = mount({ active: "a" });
    act(() => first.api.onNext());
    expect(first.activateTab).toHaveBeenCalledWith("b");

    const last = mount({ active: "c" });
    act(() => last.api.onNext());
    expect(last.activateTab).toHaveBeenCalledWith("a");
  });

  it("cycles to the previous tab and wraps at the start", () => {
    const mounted = mount({ active: "a" });

    act(() => mounted.api.onPrev());

    expect(mounted.activateTab).toHaveBeenCalledWith("c");
  });

  it("activates a slot and treats a negative slot as the last tab", () => {
    const mounted = mount();

    act(() => mounted.api.onActivate(1));
    expect(mounted.activateTab).toHaveBeenCalledWith("b");

    act(() => mounted.api.onActivate(-1));
    expect(mounted.activateTab).toHaveBeenCalledWith("c");
  });

  it("ignores a slot the deck does not have", () => {
    const mounted = mount();

    act(() => mounted.api.onActivate(9));

    expect(mounted.activateTab).not.toHaveBeenCalled();
  });

  it("only refocuses the current tab while a Mono covers the window", () => {
    const mounted = mount({ active: "b", mono: "mono-session" });

    act(() => mounted.api.onNext());
    act(() => mounted.api.onPrev());
    act(() => mounted.api.onVisitBack());

    expect(mounted.activateTab.mock.calls).toEqual([["b"], ["b"], ["b"]]);
  });
});

describe("useTabNavigation history", () => {
  it("walks back and commits the new history", () => {
    const mounted = mount({
      history: { back: ["a"], forward: [], current: "b" },
    });

    act(() => mounted.api.onVisitBack());

    expect(mounted.tabVisitFromHistoryRef.current).toBe(true);
    expect(mounted.commitTabVisit).toHaveBeenCalledWith({
      back: [],
      forward: ["b"],
      current: "a",
    });
    expect(mounted.activateTab).toHaveBeenCalledWith("a");
  });

  it("walks forward and commits the new history", () => {
    const mounted = mount({
      history: { back: [], forward: ["c"], current: "b" },
    });

    act(() => mounted.api.onVisitForward());

    expect(mounted.tabVisitFromHistoryRef.current).toBe(true);
    expect(mounted.commitTabVisit).toHaveBeenCalledWith({
      back: ["b"],
      forward: [],
      current: "c",
    });
    expect(mounted.activateTab).toHaveBeenCalledWith("c");
  });

  it("does nothing when there is no previous visit", () => {
    const mounted = mount();

    act(() => mounted.api.onVisitBack());

    expect(mounted.commitTabVisit).not.toHaveBeenCalled();
    expect(mounted.activateTab).not.toHaveBeenCalled();
  });

  it("prunes visits to tabs that closed", () => {
    const mounted = mount({
      open: ["a", "b"],
      history: { back: ["a", "gone"], forward: [], current: "b" },
    });

    act(() => mounted.api.onVisitBack());

    expect(mounted.activateTab).toHaveBeenCalledWith("a");
    expect(mounted.commitTabVisit).toHaveBeenCalledWith({
      back: [],
      forward: ["b"],
      current: "a",
    });
  });

  it("keeps recording visits through the same ref", () => {
    const mounted = mount({ open: ["a", "b"] });
    mounted.tabVisitRef.current = recordTabVisit(
      mounted.tabVisitRef.current,
      "b",
    );

    act(() => mounted.api.onVisitBack());

    expect(mounted.activateTab).toHaveBeenCalledWith("a");
  });
});
