/**
 * Characterization for the workspace tab-group model before it is split into
 * modules. The existing suite covers the main flows; these assertions pin the
 * neighboring invariants (order, focus, pane tree, ids) the split must keep.
 */
import { describe, expect, it } from "vitest";
import {
  leaf,
  leafIds,
  newFileTab,
  newTab,
  splitPane,
  type WorkspaceTab,
} from "./layout";
import {
  DEFAULT_RUNTIME_MODE,
  type Session,
} from "../../sessions/model/session";
import {
  applyDetachPaneToTab,
  applyPlaceSessionOnPane,
  applyPlaceTabOnPane,
  filterTabsForProject,
  planWorkspaceTabClose,
  removeSessionsFromTabs,
  replaceGroupInTabOrder,
  workspaceTabCwd,
} from "./workspaceTabGroups";

function session(id: string, cwd: string): Session {
  return {
    id,
    cwd,
    harness: "opencode",
    title: "",
    blocks: [],
    busy: false,
    model: "",
    modelSettings: {},
    runtimeMode: DEFAULT_RUNTIME_MODE,
  };
}

function tab(id: string, sessionId: string): WorkspaceTab {
  return { ...newTab(sessionId), id };
}

describe("workspaceTabCwd identity and fallbacks", () => {
  it("uses the first session for a repeated id", () => {
    const target = tab("t1", "s1");
    expect(
      workspaceTabCwd(target, [
        session("s1", "/first"),
        session("s1", "/second"),
      ]),
    ).toBe("/first");
  });

  it("skips blank cwds and falls back to the focused file", () => {
    const file = newFileTab("/projects/alpha/readme.md", "/projects/alpha");
    const pane = { id: "editor", files: [file], activeFileId: file.id };
    const target = {
      ...tab("t1", "s1"),
      focusedId: pane.id,
      layout: splitPane(leaf("s1"), "s1", "right", pane.id),
      editorPanes: [pane],
    };
    expect(workspaceTabCwd(target, [session("s1", "~")])).toBe(
      "/projects/alpha",
    );
  });
});

describe("applyPlaceSessionOnPane identity", () => {
  const sessions = [
    session("a", "/projects/alpha"),
    session("b", "/projects/alpha"),
  ];

  it("moves an already-mounted chat inside the same tab instead of duplicating it", () => {
    const source = {
      ...tab("t1", "a"),
      layout: splitPane(leaf("a"), "a", "right", "b"),
    };
    const next = applyPlaceSessionOnPane({
      tabs: [source],
      sessions,
      sessionId: "b",
      targetId: "a",
      edge: "left",
      replaceTarget: false,
      scope: "workspace",
      createReplacement: () => session("replacement", "/projects/alpha"),
    });
    expect(leafIds(next!.tabs[0]!.layout)).toEqual(["b", "a"]);
    expect(next?.tabs).toHaveLength(1);
  });

  it("returns null when the source and target are the same pane or the target is gone", () => {
    const source = tab("t1", "a");
    const place = (sessionId: string, targetId: string) =>
      applyPlaceSessionOnPane({
        tabs: [source],
        sessions,
        sessionId,
        targetId,
        edge: "right",
        replaceTarget: false,
        scope: "workspace",
        createReplacement: () => session("replacement", "/projects/alpha"),
      });
    expect(place("a", "a")).toBeNull();
    expect(place("b", "missing")).toBeNull();
  });
});

describe("applyPlaceTabOnPane identity", () => {
  it("refuses the same tab and tabs that already share a pane", () => {
    const first = tab("t1", "a");
    const second = {
      ...tab("t2", "b"),
      layout: splitPane(leaf("b"), "b", "right", "a"),
    };
    expect(
      applyPlaceTabOnPane({
        tabs: [first, second],
        sessions: [
          session("a", "/projects/alpha"),
          session("b", "/projects/alpha"),
        ],
        sourceTabId: "t1",
        targetId: "a",
        edge: "right",
        replaceTarget: false,
      }),
    ).toBeNull();
    expect(
      applyPlaceTabOnPane({
        tabs: [first, second],
        sessions: [
          session("a", "/projects/alpha"),
          session("b", "/projects/alpha"),
        ],
        sourceTabId: "t2",
        targetId: "a",
        edge: "right",
        replaceTarget: false,
      }),
    ).toBeNull();
  });
});

describe("applyDetachPaneToTab grouping", () => {
  it("keeps the source group only when the detached tab lands beside it", () => {
    const source: WorkspaceTab = {
      ...tab("source-tab", "a"),
      layout: splitPane(leaf("a"), "a", "right", "b"),
      groupId: "group-a",
    };
    const sibling: WorkspaceTab = {
      ...tab("sibling-tab", "c"),
      groupId: "group-a",
    };
    const outsider: WorkspaceTab = { ...tab("outsider-tab", "d") };

    const beside = applyDetachPaneToTab({
      tabs: [source, sibling],
      paneId: "b",
      targetTabId: sibling.id,
      position: "after",
      createTabId: () => "detached",
    });
    expect(beside?.tabs.find((entry) => entry.id === "detached")?.groupId).toBe(
      "group-a",
    );

    const away = applyDetachPaneToTab({
      tabs: [source, outsider],
      paneId: "b",
      targetTabId: outsider.id,
      position: "after",
      createTabId: () => "detached",
    });
    expect(
      away?.tabs.find((entry) => entry.id === "detached")?.groupId,
    ).toBeUndefined();
  });
});

describe("removeSessionsFromTabs focus", () => {
  it("keeps diff focus when the removed pane was not focused", () => {
    const mixed: WorkspaceTab = {
      ...tab("mixed", "a"),
      layout: splitPane(leaf("a"), "a", "right", "b"),
      focusedId: "b",
      diffFocused: true,
    };
    const [next] = removeSessionsFromTabs([mixed], new Set(["a"]));
    expect(next.focusedId).toBe("b");
    expect(next.diffFocused).toBe(true);
  });
});

describe("planWorkspaceTabClose scope", () => {
  it("uses the global neighbor in workspace scope even when a worktree filter exists", () => {
    const alpha = session("a", "/projects/alpha");
    const beta = session("b", "/projects/beta");
    expect(
      planWorkspaceTabClose({
        tabs: [tab("ta", "a"), tab("tb", "b")],
        sessions: [alpha, beta],
        closingTabId: "ta",
        scope: "workspace",
        worktreeOf: () => "/only-one-worktree",
      }),
    ).toEqual({ action: "close", nextActiveTabId: "tb" });
  });
});

describe("replaceGroupInTabOrder immutability", () => {
  it("does not mutate the caller's order", () => {
    const order = ["a", "b", "c"];
    expect(replaceGroupInTabOrder(order, 1, 1, ["x", "y"])).toEqual([
      "a",
      "x",
      "y",
      "c",
    ]);
    expect(order).toEqual(["a", "b", "c"]);
  });
});

describe("filterTabsForProject order", () => {
  it("keeps the original tab order", () => {
    const tabs = [tab("t1", "a"), tab("t2", "b"), tab("t3", "c")];
    const sessions = [
      session("a", "/projects/alpha"),
      session("b", "/projects/beta"),
      session("c", "/projects/alpha"),
    ];
    expect(
      filterTabsForProject(tabs, sessions, "/projects/alpha").map(
        (entry) => entry.id,
      ),
    ).toEqual(["t1", "t3"]);
  });
});
