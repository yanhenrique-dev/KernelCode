// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  useDisplayedTabClose,
  type DisplayedTabNavigation,
} from "./useDisplayedTabClose";

type Api = ReturnType<typeof useDisplayedTabClose>;
type Options = Parameters<typeof useDisplayedTabClose>[0];

let root: Root;
let container: HTMLDivElement;

function makeOptions(overrides: Partial<Options> = {}) {
  const navigation: DisplayedTabNavigation = {
    tabs: [
      { id: "app-view:search" },
      { id: "tab-1" },
    ] as unknown as DisplayedTabNavigation["tabs"],
    activeId: "app-view:search",
    select: vi.fn(),
  };
  const options = {
    displayedTabNavigation: { current: navigation },
    activeTabIdRef: { current: "tab-1" },
    insetLayout: false,
    monoCovers: false,
    monoViewTabId: undefined,
    activeAppView: undefined,
    removeAppView: vi.fn(),
    closeMonoView: vi.fn(),
    setOpenMonoTabs: vi.fn(),
    setTitleTabOrder: vi.fn(),
    onCloseTitleTab: vi.fn(),
    onCloseTabs: vi.fn(),
    onCloseEveryTab: vi.fn(),
    onCloseFocused: vi.fn(),
    ...overrides,
  } satisfies Options;
  return options;
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useDisplayedTabClose(options);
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

describe("useDisplayedTabClose", () => {
  it("routes a view tab to its view and a workspace tab to the title close", () => {
    const options = makeOptions();
    const get = mount(options);
    act(() => get().onCloseDisplayedTab("app-view:search"));
    expect(options.removeAppView).toHaveBeenCalledWith("search");
    expect(options.onCloseTitleTab).not.toHaveBeenCalled();
    act(() => get().onCloseDisplayedTab("tab-1"));
    expect(options.onCloseTitleTab).toHaveBeenCalledWith("tab-1");
  });

  it("falls back to a surviving workspace tab when the active one closes", () => {
    const options = makeOptions();
    options.displayedTabNavigation.current.tabs = [
      { id: "app-view:search" },
      { id: "tab-1" },
      { id: "tab-2" },
    ] as unknown as DisplayedTabNavigation["tabs"];
    const get = mount(options);
    act(() =>
      get().onCloseDisplayedTabs(["app-view:search", "tab-1"], "app-view:search"),
    );
    expect(options.removeAppView).toHaveBeenCalledWith("search");
    expect(options.onCloseTabs).toHaveBeenCalledWith(["tab-1"], "tab-2");
    expect(options.onCloseEveryTab).not.toHaveBeenCalled();
    expect(options.displayedTabNavigation.current.select).toHaveBeenCalledWith(
      "app-view:search",
    );
  });

  it("closes a mono tab and selects its neighbor", () => {
    const options = makeOptions({
      insetLayout: true,
      monoCovers: true,
      monoViewTabId: "mono:abc",
      activeAppView: undefined,
    });
    options.displayedTabNavigation.current.tabs = [
      { id: "mono:abc" },
      { id: "tab-1" },
    ] as unknown as DisplayedTabNavigation["tabs"];
    options.displayedTabNavigation.current.activeId = "mono:abc";
    const get = mount(options);
    act(() => get().onCloseVisibleTab());
    expect(options.setOpenMonoTabs).toHaveBeenCalled();
    const update = vi.mocked(options.setOpenMonoTabs).mock.calls[0][0] as (
      current: string[],
    ) => string[];
    expect(update(["abc", "def"])).toEqual(["def"]);
    expect(options.displayedTabNavigation.current.select).toHaveBeenCalledWith(
      "tab-1",
    );
  });

  it("puts a mono view away when no neighbor remains", () => {
    const options = makeOptions({
      insetLayout: true,
      monoCovers: true,
      monoViewTabId: "mono:abc",
    });
    options.displayedTabNavigation.current.tabs = [
      { id: "mono:abc" },
    ] as unknown as DisplayedTabNavigation["tabs"];
    options.displayedTabNavigation.current.activeId = "mono:abc";
    const get = mount(options);
    act(() => get().onCloseVisibleTab());
    expect(options.closeMonoView).toHaveBeenCalled();
  });

  it("delegates to the focused close outside the inset layout", () => {
    const options = makeOptions();
    const get = mount(options);
    act(() => get().onCloseVisibleTab());
    expect(options.onCloseFocused).toHaveBeenCalled();
  });
});
