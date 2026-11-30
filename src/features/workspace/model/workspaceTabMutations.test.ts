import { describe, expect, it } from "vitest";

import {
  leaf,
  leafIds,
  newFileTab,
  newTab,
  openEditorTab,
  splitPane,
  type WorkspaceTab,
} from "./layout";
import {
  movePaneInTabs,
  reorderPaneFiles,
  reorderWorkspaceTabs,
} from "./workspaceTabMutations";

function tab(id: string): WorkspaceTab {
  return { ...newTab(id), id };
}

describe("workspaceTabMutations", () => {
  it("reorders visible tabs by id", () => {
    const tabs = [tab("a"), tab("b"), tab("c")];
    expect(
      reorderWorkspaceTabs(tabs, ["c", "a", "b"], undefined, () => undefined).map(
        (entry) => entry.id,
      ),
    ).toEqual(["c", "a", "b"]);
  });

  it("reorders files inside the targeted pane only", () => {
    const first = newFileTab("/repo/a.ts", "/repo");
    const second = newFileTab("/repo/b.ts", "/repo");
    const value = openEditorTab(newTab("s"), first, { pin: true });
    const withSecond = openEditorTab(value, second, { pin: true });
    const paneId = withSecond.editorPanes[0]!.id;
    const [reordered] = reorderPaneFiles([withSecond], paneId, [
      second.id,
      first.id,
    ]);
    expect(reordered.editorPanes[0]!.files.map((file) => file.id)).toEqual([
      second.id,
      first.id,
    ]);
  });

  it("moves a pane and focuses it", () => {
    const value = tab("a");
    value.layout = splitPane(leaf("a"), "a", "right", "b");
    const [moved] = movePaneInTabs([value], "b", "a", "left");
    expect(moved.focusedId).toBe("b");
    expect(leafIds(moved.layout)).toEqual(["b", "a"]);
  });
});
