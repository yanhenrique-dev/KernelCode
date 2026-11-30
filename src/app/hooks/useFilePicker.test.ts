// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useFilePicker } from "./useFilePicker";

type Result = ReturnType<typeof useFilePicker>;

let container: HTMLDivElement;
let root: Root;
let latest: Result | null = null;

function Probe() {
  latest = useFilePicker();
  return null;
}

describe("useFilePicker", () => {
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

  it("starts closed with an empty query", () => {
    expect(latest?.open).toBe(false);
    expect(latest?.initialQuery).toBe("");
    expect(latest?.resetToken).toBe(0);
    expect(latest?.openRef.current).toBe(false);
  });

  it("opens with the requested query and bumps the reset token", () => {
    act(() => latest?.openFilePicker(">"));
    expect(latest?.open).toBe(true);
    expect(latest?.initialQuery).toBe(">");
    expect(latest?.resetToken).toBe(1);
    expect(latest?.openRef.current).toBe(true);
  });

  it("defaults to an empty query for quick open", () => {
    act(() => latest?.openFilePicker());
    expect(latest?.initialQuery).toBe("");
    expect(latest?.resetToken).toBe(1);
  });

  it("bumps the token again when reopened with the same query", () => {
    act(() => latest?.openFilePicker("abc"));
    act(() => latest?.closeFilePicker());
    act(() => latest?.openFilePicker("abc"));
    expect(latest?.resetToken).toBe(2);
    expect(latest?.open).toBe(true);
  });

  it("keeps the ref and callbacks stable across rerenders", () => {
    const before = latest;
    act(() => root.render(createElement(Probe)));
    expect(latest?.openRef).toBe(before?.openRef);
    expect(latest?.openFilePicker).toBe(before?.openFilePicker);
    expect(latest?.closeFilePicker).toBe(before?.closeFilePicker);
  });
});
