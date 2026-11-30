import { describe, expect, it } from "vitest";
import { newTab } from "./layout";
import {
  collectWorkspaceSnapshot,
  parseWorkspaceSnapshot,
} from "./workspaceSnapshot";

function raw(sizes: number[]) {
  return {
    activeTabId: "t1",
    tabs: [
      {
        id: "t1",
        layout: {
          type: "split",
          id: "s1",
          dir: "right",
          children: [
            { type: "leaf", id: "p1" },
            { type: "leaf", id: "p2" },
          ],
          sizes,
        },
        editorPanes: [],
        terminalPanes: [],
        focusedId: "p1",
      },
    ],
    sessions: [],
  };
}

function sizesOf(sizes: number[]): number[] {
  const parsed = parseWorkspaceSnapshot(raw(sizes));
  expect(parsed).not.toBeNull();
  const layout = parsed!.tabs[0].layout;
  expect(layout.type).toBe("split");
  return layout.type === "split" ? layout.sizes : [];
}

describe("parseWorkspaceSnapshot layout sizes", () => {
  it("turns a legacy absolute split into ratios", () => {
    expect(sizesOf([1, 1])).toEqual([0.5, 0.5]);
    expect(sizesOf([3, 1])).toEqual([0.75, 0.25]);
  });

  it("falls back to equal panes when a size is zero or negative", () => {
    expect(sizesOf([0, 1])).toEqual([0.5, 0.5]);
    expect(sizesOf([-1, 2])).toEqual([0.5, 0.5]);
    expect(sizesOf([1, Number.NaN])).toEqual([0.5, 0.5]);
  });
});

function tabWith(patch: Record<string, unknown>) {
  const snapshot = raw([1, 1]);
  Object.assign(snapshot.tabs[0], patch);
  return snapshot;
}

const file = { id: "f1", path: "/repo/a.ts", cwd: "/repo" };
const otherFile = { id: "f2", path: "/repo/b.ts", cwd: "/repo" };

describe("parseWorkspaceSnapshot pane focus", () => {
  it("falls back to the first leaf when focusedId names a closed pane", () => {
    const parsed = parseWorkspaceSnapshot(tabWith({ focusedId: "gone" }));
    expect(parsed).not.toBeNull();
    expect(parsed!.tabs[0].focusedId).toBe("p1");
  });

  it("drops panes the layout no longer contains", () => {
    const parsed = parseWorkspaceSnapshot(
      tabWith({
        editorPanes: [
          { id: "p1", files: [file], activeFileId: "f1" },
          { id: "closed", files: [otherFile], activeFileId: "f2" },
        ],
        focusedId: "closed",
      }),
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.tabs[0].editorPanes.map((pane) => pane.id)).toEqual(["p1"]);
    expect(parsed!.tabs[0].focusedId).toBe("p1");
  });
});

describe("collectWorkspaceSnapshot active tab", () => {
  it("points the saved active tab at a tab that survived filtering", () => {
    const kept = newTab("s1");
    const dropped = newTab("s2");
    const snapshot = collectWorkspaceSnapshot(
      [kept, dropped],
      [],
      dropped.id,
      "/repo",
      new Map(),
      [],
      undefined,
      (tab) => tab.id === kept.id,
    );

    expect(snapshot.tabs.map((tab) => tab.id)).toEqual([kept.id]);
    expect(snapshot.activeTabId).toBe(kept.id);
  });
});
