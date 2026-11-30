// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRightPanelState } from "./useRightPanelState";

const saveOpen = vi.fn();
const saveTab = vi.fn();
const saveWidth = vi.fn();

vi.mock("../../features/settings/model/appearance", () => ({
  loadRightPanelOpen: () => true,
  loadRightPanelTab: () => "explorer",
  loadRightPanelWidth: () => 288,
  RIGHT_PANEL_WIDTH_DEFAULT: 288,
  RIGHT_PANEL_WIDTH_MAX: 640,
  RIGHT_PANEL_WIDTH_MIN: 220,
  saveRightPanelOpen: (value: boolean) => saveOpen(value),
  saveRightPanelTab: (value: string) => saveTab(value),
  saveRightPanelWidth: (value: number) => saveWidth(value),
}));

vi.mock("../../shared/hooks/useDragResize", () => ({
  useDragResize: () => ({
    width: 288,
    dragging: false,
    setPaneRef: vi.fn(),
    onPointerDown: vi.fn(),
    onDoubleClick: vi.fn(),
  }),
}));

let root: Root;
let container: HTMLDivElement;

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

function mount() {
  let api!: ReturnType<typeof useRightPanelState>;
  function Probe() {
    api = useRightPanelState();
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return { get: () => api };
}

describe("useRightPanelState", () => {
  it("starts from the persisted state", () => {
    const { get } = mount();
    expect(get().open).toBe(true);
    expect(get().tab).toBe("explorer");
  });

  it("closes and reopens the panel, persisting each change", () => {
    const { get } = mount();
    act(() => get().toggle());
    expect(get().open).toBe(false);
    expect(get().closing).toBe(true);
    expect(saveOpen).toHaveBeenLastCalledWith(false);
    act(() => get().toggle());
    expect(get().open).toBe(true);
    expect(get().closing).toBe(false);
    expect(saveOpen).toHaveBeenLastCalledWith(true);
  });

  it("shows a tab and persists it", () => {
    const { get } = mount();
    act(() => get().show("changes"));
    expect(get().tab).toBe("changes");
    expect(saveTab).toHaveBeenCalledWith("changes");
    expect(saveOpen).toHaveBeenLastCalledWith(true);
  });
});
