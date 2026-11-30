// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DisplayedTabNavigation } from "./useDisplayedTabClose";
import { useDisplayedTabShortcuts } from "./useDisplayedTabShortcuts";

type Api = ReturnType<typeof useDisplayedTabShortcuts>;
type Options = Parameters<typeof useDisplayedTabShortcuts>[0];

let root: Root;
let container: HTMLDivElement;

function makeOptions(overrides: Partial<Options> = {}) {
  const navigation: DisplayedTabNavigation = {
    tabs: [
      { id: "tab-1" },
      { id: "tab-2" },
      { id: "app-view:search" },
    ] as unknown as DisplayedTabNavigation["tabs"],
    activeId: "tab-2",
  };
  return {
    insetLayout: true,
    monoCovers: false,
    monoViewTabId: undefined,
    activeAppView: undefined,
    activeTabId: "tab-2",
    titleTabs: navigation.tabs,
    displayedTabNavigation: { current: navigation },
    onSelectTitleTab: vi.fn(),
    onNext: vi.fn(),
    onPrev: vi.fn(),
    onActivate: vi.fn(),
    onCloseOtherTabs: vi.fn(),
    onCloseAllTabs: vi.fn(),
    onCloseDisplayedTabs: vi.fn(),
    onCloseAllDisplayedTabs: vi.fn(),
    ...overrides,
  } satisfies Options;
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useDisplayedTabShortcuts(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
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

describe("useDisplayedTabShortcuts", () => {
  it("cycles through the shown tabs and wraps around", () => {
    const middle = makeOptions();
    mount(middle)().onCycleVisibleTab(1);
    expect(middle.onSelectTitleTab).toHaveBeenCalledWith("app-view:search");

    const last = makeOptions({ activeTabId: "app-view:search" });
    mount(last)().onCycleVisibleTab(1);
    expect(last.onSelectTitleTab).toHaveBeenCalledWith("tab-1");

    const first = makeOptions({ activeTabId: "tab-1" });
    mount(first)().onCycleVisibleTab(-1);
    expect(first.onSelectTitleTab).toHaveBeenCalledWith("app-view:search");
  });

  it("delegates cycle and activation outside the inset layout", () => {
    const options = makeOptions({ insetLayout: false });
    const get = mount(options);
    act(() => get().onCycleVisibleTab(1));
    expect(options.onNext).toHaveBeenCalled();
    act(() => get().onCycleVisibleTab(-1));
    expect(options.onPrev).toHaveBeenCalled();
    act(() => get().onActivateVisibleTab(0));
    expect(options.onActivate).toHaveBeenCalledWith(0);
  });

  it("activates a slot, with -1 meaning the last tab", () => {
    const options = makeOptions();
    const get = mount(options);
    act(() => get().onActivateVisibleTab(0));
    expect(options.onSelectTitleTab).toHaveBeenCalledWith("tab-1");
    act(() => get().onActivateVisibleTab(-1));
    expect(options.onSelectTitleTab).toHaveBeenLastCalledWith(
      "app-view:search",
    );
  });

  it("closes the other shown tabs around the active one", () => {
    const options = makeOptions();
    const get = mount(options);
    act(() => get().onCloseOtherVisibleTabs());
    expect(options.onCloseDisplayedTabs).toHaveBeenCalledWith(
      ["tab-1", "app-view:search"],
      "tab-2",
    );
  });

  it("closes every shown tab", () => {
    const options = makeOptions();
    const get = mount(options);
    act(() => get().onCloseAllVisibleTabs());
    expect(options.onCloseAllDisplayedTabs).toHaveBeenCalledWith([
      "tab-1",
      "tab-2",
      "app-view:search",
    ]);
  });

  it("delegates both close shortcuts outside the inset layout", () => {
    const options = makeOptions({ insetLayout: false });
    const get = mount(options);
    act(() => get().onCloseOtherVisibleTabs());
    act(() => get().onCloseAllVisibleTabs());
    expect(options.onCloseOtherTabs).toHaveBeenCalled();
    expect(options.onCloseAllTabs).toHaveBeenCalled();
  });
});
