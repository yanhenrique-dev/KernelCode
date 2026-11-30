// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useFileEditorStatus } from "./useFileEditorStatus";

type Result = ReturnType<typeof useFileEditorStatus>;

let container: HTMLDivElement;
let root: Root;
let latest: Result | null = null;
let initial: readonly string[] | undefined;

function Probe() {
  latest = useFileEditorStatus(initial);
  return null;
}

function mount(ids?: readonly string[]) {
  initial = ids;
  root = createRoot(container);
  act(() => root.render(createElement(Probe)));
}

describe("useFileEditorStatus", () => {
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    latest = null;
    initial = undefined;
  });

  it("starts empty without transferred dirty files", () => {
    mount();
    expect(latest?.dirtyFiles).toEqual(new Set());
    expect(latest?.fileErrorCounts).toEqual(new Map());
    expect(latest?.dirtyFilesRef.current).toBe(latest?.dirtyFiles);
  });

  it("seeds dirty files from a window transfer only on first render", () => {
    mount(["/repo/a.ts", "/repo/b.ts"]);
    expect(latest?.dirtyFiles).toEqual(new Set(["/repo/a.ts", "/repo/b.ts"]));

    initial = ["/repo/other.ts"];
    act(() => root.render(createElement(Probe)));
    expect(latest?.dirtyFiles).toEqual(new Set(["/repo/a.ts", "/repo/b.ts"]));
  });

  it("keeps the dirty ref in sync with functional setters", () => {
    mount();
    act(() => latest?.setDirtyFiles((current) => new Set(current).add("a.ts")));
    expect(latest?.dirtyFiles.has("a.ts")).toBe(true);
    expect(latest?.dirtyFilesRef.current.has("a.ts")).toBe(true);
  });

  it("tracks lint counts independently of dirty state", () => {
    mount();
    act(() =>
      latest?.setFileErrorCounts((current) =>
        new Map(current).set("a.ts", 2),
      ),
    );
    expect(latest?.fileErrorCounts.get("a.ts")).toBe(2);
    expect(latest?.dirtyFiles.size).toBe(0);
  });

  it("keeps the ref and setters stable across rerenders", () => {
    mount();
    const before = latest;
    act(() => root.render(createElement(Probe)));
    expect(latest?.dirtyFilesRef).toBe(before?.dirtyFilesRef);
    expect(latest?.setDirtyFiles).toBe(before?.setDirtyFiles);
    expect(latest?.setFileErrorCounts).toBe(before?.setFileErrorCounts);
  });
});
