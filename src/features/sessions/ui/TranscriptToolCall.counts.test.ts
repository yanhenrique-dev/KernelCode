// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveEditDiffCounts } from "../../settings/model/displayPrefs";
import { saveLocale } from "../../../shared/lib/locale";
import { ToolCallSummary } from "./TranscriptToolCall";

const preview = {
  kind: "write" as const,
  path: "/Users/dev/project/src/App.tsx",
  fileName: "App.tsx",
  additions: 12,
  deletions: 3,
  lines: [{ kind: "add" as const, text: "export const app = 1;" }],
};

let container: HTMLDivElement;
let root: Root;

function render() {
  act(() =>
    root.render(
      createElement(ToolCallSummary, {
        label: "Edit src/App.tsx",
        preview,
        cwd: "/Users/dev/project",
        interactive: false,
      }),
    ),
  );
  return container.textContent ?? "";
}

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  saveLocale("en");
  saveEditDiffCounts(true);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("ToolCallSummary line counts", () => {
  it("shows the added and removed lines beside the file", () => {
    const text = render();
    expect(text).toContain("+12");
    expect(text).toContain("-3");
  });

  it("hides them when the setting is off, keeping the file", () => {
    act(() => {
      saveEditDiffCounts(false);
    });
    const text = render();
    expect(text).toContain("App.tsx");
    expect(text).not.toContain("+12");
  });

  it("says nothing when the preview carries no counts", () => {
    act(() =>
      root.render(
        createElement(ToolCallSummary, {
          label: "Edit src/App.tsx",
          preview: { ...preview, additions: 0, deletions: 0 },
          cwd: "/Users/dev/project",
          interactive: false,
        }),
      ),
    );
    expect(container.textContent ?? "").not.toContain("+0");
  });
});
