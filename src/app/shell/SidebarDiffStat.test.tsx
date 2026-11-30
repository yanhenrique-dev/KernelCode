// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiffStat, diffStatLabel } from "./SidebarDiffStat";

let root: Root;
let container: HTMLDivElement;

function render(additions: number, deletions: number) {
  act(() => root.render(createElement(DiffStat, { additions, deletions })));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("diffStatLabel", () => {
  it("formats additions and deletions with stable separators", () => {
    expect(diffStatLabel(12, 3)).toBe("+12 -3");
    expect(diffStatLabel(1_234, 0)).toBe("+1,234");
    expect(diffStatLabel(0, 5)).toBe("-5");
    expect(diffStatLabel(0, 0)).toBe("");
  });
});

describe("DiffStat", () => {
  it("renders nothing without changes", () => {
    render(0, 0);
    expect(container.innerHTML).toBe("");
  });

  it("renders compact addition and deletion counts", () => {
    render(12, 3);
    expect(container.textContent).toContain("+12");
    expect(container.textContent).toContain("-3");
  });
});
