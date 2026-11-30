// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useEditorNavigation } from "./useEditorNavigation";

type Result = ReturnType<typeof useEditorNavigation>;

let container: HTMLDivElement;
let root: Root;
let latest: Result | null = null;

function Probe() {
  latest = useEditorNavigation();
  return null;
}

describe("useEditorNavigation", () => {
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

  it("starts without a target", () => {
    expect(latest?.editorNavigation).toBeNull();
  });

  it("stamps the path, line, column and a first token", () => {
    act(() =>
      latest?.requestEditorNavigation("/repo/src/a.ts", {
        line: 12,
        column: 4,
      }),
    );
    expect(latest?.editorNavigation).toEqual({
      path: "/repo/src/a.ts",
      line: 12,
      column: 4,
      token: 1,
    });
  });

  it("increments the token when the same path is requested again", () => {
    act(() =>
      latest?.requestEditorNavigation("/repo/src/a.ts", { line: 12 }),
    );
    act(() =>
      latest?.requestEditorNavigation("/repo/src/a.ts", { line: 12 }),
    );
    expect(latest?.editorNavigation).toEqual({
      path: "/repo/src/a.ts",
      line: 12,
      token: 2,
    });
  });

  it("keeps the callback identity stable across rerenders", () => {
    const before = latest?.requestEditorNavigation;
    act(() => root.render(createElement(Probe)));
    expect(latest?.requestEditorNavigation).toBe(before);
  });
});
