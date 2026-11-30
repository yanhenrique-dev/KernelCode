// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  useSidebarRailState,
  type SidebarRailPorts,
} from "./useSidebarRailState";

type Result = ReturnType<typeof useSidebarRailState>;

const saveRail = vi.fn();
const saveSidebar = vi.fn();
const ports: SidebarRailPorts = {
  loadProjectRailOpen: () => true,
  loadSessionSidebarOpen: () => false,
  loadCollapsedProjectRailMode: () => "compact",
  saveProjectRailOpen: saveRail,
  saveSessionSidebarOpen: saveSidebar,
};

let container: HTMLDivElement;
let root: Root;
let latest: Result | null = null;

function Probe() {
  latest = useSidebarRailState(ports);
  return null;
}

describe("useSidebarRailState", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(createElement(Probe)));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    latest = null;
    saveRail.mockClear();
    saveSidebar.mockClear();
  });

  it("loads the rail, sidebar and collapsed mode through ports", () => {
    expect(latest?.projectRailOpen).toBe(true);
    expect(latest?.sessionSidebarOpen).toBe(false);
    expect(latest?.collapsedProjectRailMode).toBe("compact");
  });

  it("toggles and persists the session sidebar", () => {
    act(() => latest?.toggleSessionSidebar());
    expect(latest?.sessionSidebarOpen).toBe(true);
    expect(saveSidebar).toHaveBeenCalledWith(true);
    act(() => latest?.toggleSessionSidebar());
    expect(latest?.sessionSidebarOpen).toBe(false);
    expect(saveSidebar).toHaveBeenLastCalledWith(false);
  });

  it("toggles and persists the project rail", () => {
    act(() => latest?.toggleProjectRail());
    expect(latest?.projectRailOpen).toBe(false);
    expect(saveRail).toHaveBeenCalledWith(false);
    act(() => latest?.toggleProjectRail());
    expect(latest?.projectRailOpen).toBe(true);
    expect(saveRail).toHaveBeenLastCalledWith(true);
  });

  it("changes the collapsed mode without persisting a toggle", () => {
    act(() => latest?.setCollapsedProjectRailMode("hidden"));
    expect(latest?.collapsedProjectRailMode).toBe("hidden");
    expect(saveRail).not.toHaveBeenCalled();
    expect(saveSidebar).not.toHaveBeenCalled();
  });

  it("keeps toggle identities stable across rerenders", () => {
    const before = latest;
    act(() => root.render(createElement(Probe)));
    expect(latest?.toggleProjectRail).toBe(before?.toggleProjectRail);
    expect(latest?.toggleSessionSidebar).toBe(before?.toggleSessionSidebar);
  });
});
