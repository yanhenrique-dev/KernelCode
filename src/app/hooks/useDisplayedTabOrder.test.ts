// @vitest-environment happy-dom
import { act, createElement, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDisplayedTabOrder } from "./useDisplayedTabOrder";

let root: Root;
let container: HTMLDivElement;

function mount(options: {
  setTitleTabOrder: Dispatch<SetStateAction<string[]>>;
  onReorderTabs: (ids: string[], movedId?: string) => void;
}) {
  let reorder!: (ids: string[], movedId?: string) => void;
  function Probe() {
    reorder = useDisplayedTabOrder(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => reorder;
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

describe("useDisplayedTabOrder", () => {
  it("reorders the title tabs and forwards only workspace ids", () => {
    const setTitleTabOrder = vi.fn();
    const onReorderTabs = vi.fn();
    mount({ setTitleTabOrder, onReorderTabs })()(
      ["app-view:search", "tab-2", "tab-1"],
      "tab-1",
    );
    const update = setTitleTabOrder.mock.calls[0][0] as (
      current: string[],
    ) => string[];
    expect(update(["tab-1", "app-view:search", "tab-2"])).toEqual([
      "app-view:search",
      "tab-2",
      "tab-1",
    ]);
    expect(onReorderTabs).toHaveBeenCalledWith(["tab-2", "tab-1"], "tab-1");
  });

  it("drops a moved view tab from the workspace reorder", () => {
    const onReorderTabs = vi.fn();
    mount({
      setTitleTabOrder: vi.fn(),
      onReorderTabs,
    })()(["tab-1", "app-view:search"], "app-view:search");
    expect(onReorderTabs).toHaveBeenCalledWith(["tab-1"], undefined);
  });
});
