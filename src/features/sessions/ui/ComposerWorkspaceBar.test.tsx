// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ComposerWorkspaceBar,
  type ComposerWorkspaceBarProps,
} from "./ComposerWorkspaceBar";

const { contextBar } = vi.hoisted(() => ({ contextBar: vi.fn() }));

vi.mock("./ComposerContextBar", () => ({
  ComposerContextBar: (props: Record<string, unknown>) => {
    contextBar(props);
    return createElement("div", { "data-testid": "context-bar" });
  },
}));

let container: HTMLDivElement;
let root: Root;
let props: ComposerWorkspaceBarProps;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  props = {
    hidden: false,
    outside: true,
    project: {
      remote: false,
      hideProjectPicker: false,
      cwd: "/project",
      executionCwd: "/project",
      recents: [],
      enabled: true,
      worktreeRemoved: false,
      onCwdChange: vi.fn(),
    },
    worktree: { hideBranchPicker: true, draftWorkspace: false, busy: false },
    context: {
      compacting: false,
      compactSupported: false,
      anchor: { current: null },
    },
    onFocus: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  contextBar.mockClear();
  vi.unstubAllGlobals();
});

async function render(overrides: Partial<ComposerWorkspaceBarProps> = {}) {
  await act(async () =>
    root.render(createElement(ComposerWorkspaceBar, { ...props, ...overrides })),
  );
}

describe("ComposerWorkspaceBar", () => {
  it("renders nothing while the top bar is hidden", async () => {
    await render({ hidden: true });
    expect(contextBar).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe("");
  });

  it("maps the grouped state to the context bar", async () => {
    await render();
    expect(contextBar).toHaveBeenCalledTimes(1);
    expect(contextBar.mock.calls[0]![0]).toMatchObject({
      workspaceBarOutside: true,
      remote: false,
      hideProjectPicker: false,
      cwd: "/project",
      executionCwd: "/project",
      hideBranchPicker: true,
      draftWorkspace: false,
      busy: false,
      compacting: false,
      compactSupported: false,
    });
  });
});
