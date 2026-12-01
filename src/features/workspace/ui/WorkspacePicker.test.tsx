// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { branchesState, worktreesState } = vi.hoisted(() => ({
  branchesState: {
    value: {
      branches: {
        current: "main",
        detached: false,
        branches: [
          { name: "main", current: true, remote: null },
          { name: "main", current: false, remote: "origin" },
          { name: "feature/dev", current: false, remote: null },
        ],
      },
      settled: true,
    },
  },
  worktreesState: {
    value: {
      data: {
        defaultRoot: "/repo",
        worktrees: [
          {
            path: "/repo",
            branch: "main",
            head: "1111111",
            isMain: true,
            locked: false,
            prunable: false,
            missing: false,
            dirty: false,
            unpushed: 0,
            sessionIds: [],
          },
          {
            path: "/repo-wt/feature",
            branch: "feature/picker",
            head: "2222222",
            isMain: false,
            locked: false,
            prunable: false,
            missing: false,
            dirty: false,
            unpushed: 0,
            sessionIds: [],
          },
          {
            path: "/repo-wt/detached",
            branch: null,
            head: "abcdef012345",
            isMain: false,
            locked: false,
            prunable: false,
            missing: false,
            dirty: false,
            unpushed: 0,
            sessionIds: [],
          },
        ],
      },
      error: undefined as string | undefined,
    },
  },
}));

vi.mock("../../source-control/hooks/useProjectBranches", () => ({
  useProjectBranchesState: () => branchesState.value,
}));

vi.mock("../../source-control/hooks/useProjectWorktrees", () => ({
  useProjectWorktrees: () => worktreesState.value,
}));

import { WorkspacePicker } from "./WorkspacePicker";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  branchesState.value = {
    branches: {
      current: "main",
      detached: false,
      branches: [
        { name: "main", current: true, remote: null },
        { name: "main", current: false, remote: "origin" },
        { name: "feature/dev", current: false, remote: null },
      ],
    },
    settled: true,
  };
  worktreesState.value = {
    data: {
      defaultRoot: "/repo",
      worktrees: [
        {
          path: "/repo",
          branch: "main",
          head: "1111111",
          isMain: true,
          locked: false,
          prunable: false,
          missing: false,
          dirty: false,
          unpushed: 0,
          sessionIds: [],
        },
        {
          path: "/repo-wt/feature",
          branch: "feature/picker",
          head: "2222222",
          isMain: false,
          locked: false,
          prunable: false,
          missing: false,
          dirty: false,
          unpushed: 0,
          sessionIds: [],
        },
        {
          path: "/repo-wt/detached",
          branch: null,
          head: "abcdef012345",
          isMain: false,
          locked: false,
          prunable: false,
          missing: false,
          dirty: false,
          unpushed: 0,
          sessionIds: [],
        },
      ],
    },
    error: undefined,
  };
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function render(
  props: Partial<Parameters<typeof WorkspacePicker>[0]> = {},
) {
  const onModeChange = vi.fn();
  const onBaseChange = vi.fn();
  const onClose = vi.fn();
  const onOpenSettings = vi.fn();
  const onSelectWorktree = vi.fn(async () => {});
  await act(async () =>
    root.render(
      createElement(WorkspacePicker, {
        cwd: "/repo",
        mode: "current",
        onModeChange,
        onBaseChange,
        onClose,
        onOpenSettings,
        onSelectWorktree,
        ...props,
      }),
    ),
  );
  return { onModeChange, onBaseChange, onClose, onOpenSettings, onSelectWorktree };
}

async function openModeMenu() {
  const trigger = container.querySelector<HTMLButtonElement>(
    'button[aria-haspopup="dialog"]',
  )!;
  await act(async () => trigger.click());
  return document.querySelector<HTMLElement>("[data-workspace-picker]")!;
}

describe("WorkspacePicker", () => {
  it("keeps the mode menu DOM and reports the chosen mode", async () => {
    const { onModeChange, onClose } = await render();
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-haspopup="dialog"]',
    )!;
    expect(trigger.getAttribute("aria-label")).toBe(
      "Workspace Current checkout",
    );
    expect(trigger.className).toContain("max-w-48");

    const picker = await openModeMenu();
    expect(picker.getAttribute("role")).toBe("dialog");
    expect(picker.getAttribute("aria-label")).toBe("Workspace");
    expect(picker.className).toContain("p-1.5");

    const rows = [
      ...picker.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
    ];
    expect(rows.map((row) => row.textContent)).toEqual([
      "Current checkout",
      "New worktree",
    ]);
    expect(rows.map((row) => row.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
    ]);

    const settings = picker.querySelector<HTMLButtonElement>(
      'button[title="Open worktree settings"]',
    )!;
    expect(settings.textContent).toBe("Worktree settings");

    await act(async () => rows[1]!.click());
    expect(onModeChange).toHaveBeenCalledWith("worktree", "main");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-workspace-picker]")).toBeNull();
  });

  it("opens worktree settings from the fixed row without selecting a mode", async () => {
    const { onOpenSettings, onModeChange } = await render();
    const picker = await openModeMenu();
    const settings = picker.querySelector<HTMLButtonElement>(
      'button[title="Open worktree settings"]',
    )!;

    await act(async () => settings.click());

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onModeChange).not.toHaveBeenCalled();
    expect(document.querySelector("[data-workspace-picker]")).toBeNull();
  });

  it("lists existing worktrees and selects one by path", async () => {
    const { onSelectWorktree, onClose } = await render();
    const picker = await openModeMenu();
    const existing = [
      ...picker.querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent === "Existing worktree…")!;

    await act(async () => existing.click());
    const submenu = document.querySelector<HTMLElement>(
      "[data-existing-worktrees-submenu]",
    )!;
    expect(submenu.getAttribute("role")).toBe("menu");
    expect(submenu.getAttribute("aria-label")).toBe("Existing worktrees");

    const rows = [
      ...submenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    ];
    expect(rows.map((row) => row.title)).toEqual([
      "/repo-wt/feature",
      "/repo-wt/detached",
    ]);
    expect(rows.map((row) => row.textContent)).toEqual([
      "feature/picker/repo-wt/feature",
      "Detached abcdef0/repo-wt/detached",
    ]);

    await act(async () => rows[0]!.click());
    expect(onSelectWorktree).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/repo-wt/feature" }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(
      document.querySelector("[data-existing-worktrees-submenu]"),
    ).toBeNull();
  });

  it("filters base branches by ref and selects the highlighted row with Enter", async () => {
    const { onBaseChange, onClose } = await render({ mode: "worktree" });
    const baseTrigger = [
      ...container.querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent === "From main")!;
    expect(baseTrigger.getAttribute("aria-label")).toBe(
      "Create worktree from main",
    );

    await act(async () => baseTrigger.click());
    const picker = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Worktree base branch"]',
    )!;
    expect(picker).not.toBeNull();
    const input = picker.querySelector<HTMLInputElement>(
      'input[aria-label="Search base branches"]',
    )!;
    expect(input.placeholder).toBe("Search base branches…");

    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    await act(async () => {
      setter.call(input, "dev");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    const rows = [
      ...picker.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ];
    expect(rows.map((row) => row.textContent)).toEqual(["feature/dev"]);
    expect(rows[0]!.getAttribute("aria-selected")).toBe("false");

    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });

    expect(onBaseChange).toHaveBeenCalledWith("feature/dev");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(
      document.querySelector('[role="dialog"][aria-label="Worktree base branch"]'),
    ).toBeNull();
  });

  it("deduplicates remote and local refs while keeping the selected row marked", async () => {
    await render({ mode: "worktree" });
    const baseTrigger = [
      ...container.querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent === "From main")!;
    await act(async () => baseTrigger.click());

    const picker = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Worktree base branch"]',
    )!;
    const rows = [
      ...picker.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ];
    expect(rows.map((row) => row.textContent)).toEqual([
      "main",
      "origin/main",
      "feature/dev",
    ]);
    expect(rows[0]!.getAttribute("aria-selected")).toBe("true");
  });
});
