// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useAppNotices } from "./useAppNotices";

type Result = ReturnType<typeof useAppNotices>;

let container: HTMLDivElement;
let root: Root;
let latest: Result | null = null;
let installed: Parameters<typeof useAppNotices>[0] = null;

function Probe() {
  latest = useAppNotices(installed);
  return null;
}

describe("useAppNotices", () => {
  beforeEach(() => {
    installed = null;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(createElement(Probe)));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    latest = null;
  });

  it("starts with no notices", () => {
    expect(latest?.updateNotice).toBeNull();
    expect(latest?.whatsNewVersion).toBeNull();
    expect(latest?.failedProjectRemoval).toBeNull();
    expect(latest?.whatsNewVersionRef.current).toBeNull();
  });

  it("seeds the update notice from the installed update once", () => {
    installed = { version: "0.20.84" };
    act(() => root.render(createElement(Probe)));
    // Initial state is taken on the first mount only.
    act(() => root.unmount());
    root = createRoot(container);
    act(() => root.render(createElement(Probe)));
    expect(latest?.updateNotice).toEqual(installed);
  });

  it("dismisses the update and shows release notes", () => {
    act(() => latest?.setWhatsNewVersion("0.20.84"));
    expect(latest?.whatsNewVersion).toBe("0.20.84");
    expect(latest?.whatsNewVersionRef.current).toBe("0.20.84");
    act(() => latest?.setWhatsNewVersion(null));
    act(() => latest?.setUpdateNotice(null));
    expect(latest?.whatsNewVersion).toBeNull();
    expect(latest?.updateNotice).toBeNull();
  });

  it("stores failed project removals and clears them", () => {
    act(() => latest?.setFailedProjectRemoval(["/repo/a"]));
    expect(latest?.failedProjectRemoval).toEqual(["/repo/a"]);
    act(() => latest?.setFailedProjectRemoval(null));
    expect(latest?.failedProjectRemoval).toBeNull();
  });

  it("keeps the ref and setters stable across rerenders", () => {
    const before = latest;
    act(() => root.render(createElement(Probe)));
    expect(latest?.whatsNewVersionRef).toBe(before?.whatsNewVersionRef);
    expect(latest?.setUpdateNotice).toBe(before?.setUpdateNotice);
    expect(latest?.setWhatsNewVersion).toBe(before?.setWhatsNewVersion);
  });
});
