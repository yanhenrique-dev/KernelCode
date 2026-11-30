// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useFilesSearchState } from "./useFilesSearchState";

type Result = ReturnType<typeof useFilesSearchState>;

let container: HTMLDivElement;
let root: Root;
let latest: Result | null = null;

function Probe() {
  latest = useFilesSearchState();
  return null;
}

describe("useFilesSearchState", () => {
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
  });

  it("starts closed with no focus token", () => {
    expect(latest?.filesSearchOpen).toBe(false);
    expect(latest?.searchFocusToken).toBe(0);
  });

  it("opens and focuses the input", () => {
    act(() => latest?.openFilesSearch());
    expect(latest?.filesSearchOpen).toBe(true);
    expect(latest?.searchFocusToken).toBe(1);
  });

  it("bumps the token when opened again", () => {
    act(() => latest?.openFilesSearch());
    act(() => latest?.openFilesSearch());
    expect(latest?.searchFocusToken).toBe(2);
  });

  it("lets the sidebar close the input without touching the token", () => {
    act(() => latest?.openFilesSearch());
    act(() => latest?.setFilesSearchOpen(false));
    expect(latest?.filesSearchOpen).toBe(false);
    expect(latest?.searchFocusToken).toBe(1);
  });

  it("keeps the action identity stable across rerenders", () => {
    const before = latest?.openFilesSearch;
    act(() => root.render(createElement(Probe)));
    expect(latest?.openFilesSearch).toBe(before);
  });
});
