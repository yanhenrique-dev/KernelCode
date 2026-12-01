// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fs = vi.hoisted(() => ({
  gitBranches: vi.fn(),
  gitCheckout: vi.fn(),
  gitCommit: vi.fn(),
  gitCreateBranch: vi.fn(),
  gitStageAll: vi.fn(),
  gitStash: vi.fn(),
  isCheckoutBlockedByChanges: vi.fn(),
  notifyGitChanged: vi.fn(),
}));

vi.mock("../../../platform/tauri/fs", () => ({
  gitBranches: fs.gitBranches,
  subscribeGitChanged: () => () => {},
  gitCheckout: fs.gitCheckout,
  gitCommit: fs.gitCommit,
  gitCreateBranch: fs.gitCreateBranch,
  gitStageAll: fs.gitStageAll,
  gitStash: fs.gitStash,
  isCheckoutBlockedByChanges: fs.isCheckoutBlockedByChanges,
  notifyGitChanged: fs.notifyGitChanged,
}));

import { BranchPicker } from "./BranchPicker";

type Props = Parameters<typeof BranchPicker>[0];

let container: HTMLDivElement;
let root: Root;
let seq = 0;
const nextCwd = () => `/repo-characterization-${++seq}`;

function branches(list: { name: string; remote: string | null }[]) {
  return {
    current: "main",
    detached: false,
    branches: list.map((entry) => ({
      ...entry,
      current: entry.name === "main" && !entry.remote,
    })),
  };
}

async function render(props: Partial<Props> & { cwd: string }) {
  await act(async () =>
    root.render(
      createElement(BranchPicker, { branch: "main", ...props }),
    ),
  );
  await act(async () => {});
}

async function openPicker() {
  await act(async () => container.querySelector("button")!.click());
  await act(async () => {});
}

function search() {
  return document.querySelector<HTMLInputElement>(
    'input[aria-label="Search or create a branch"]',
  )!;
}

function options() {
  return [
    ...document.querySelectorAll<HTMLButtonElement>('[role="option"]'),
  ];
}

function picker() {
  return document.querySelector<HTMLElement>("[data-branch-picker]")!;
}

async function type(value: string, target = search()) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(async () => {
    setter.call(target, value);
    target.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function press(key: string) {
  await act(async () => {
    search().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

function buttonWithText(text: string) {
  return [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === text,
  )!;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  fs.gitBranches.mockReset();
  fs.gitCheckout.mockReset();
  fs.gitCommit.mockReset();
  fs.gitCreateBranch.mockReset();
  fs.gitStageAll.mockReset();
  fs.gitStash.mockReset();
  fs.isCheckoutBlockedByChanges.mockReset().mockReturnValue(false);
  fs.notifyGitChanged.mockReset();
  fs.gitBranches.mockResolvedValue(
    branches([
      { name: "main", remote: null },
      { name: "alpha", remote: null },
      { name: "beta", remote: null },
    ]),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("filters local and remote branches and keeps the create row", async () => {
  fs.gitBranches.mockResolvedValue(
    branches([
      { name: "main", remote: null },
      { name: "feature/picker", remote: null },
      { name: "remote-only", remote: "origin" },
    ]),
  );
  const cwd = nextCwd();
  await render({ cwd });
  await openPicker();

  expect(options()).toHaveLength(3);
  await type("origin");
  expect(options()).toHaveLength(1);
  expect(options()[0].textContent).toContain("remote-only");
  expect(options()[0].textContent).toContain("origin");

  await type("missing");
  expect(options()).toHaveLength(0);
  expect(picker().textContent).toContain("No matching local branches");
  expect(picker().textContent).toContain("Create and checkout missing");
});

it("moves the highlight with arrows and checks out the highlighted branch", async () => {
  const cwd = nextCwd();
  const onChange = vi.fn();
  const onClose = vi.fn();
  const onDismiss = vi.fn();
  await render({ cwd, onChange, onClose, onDismiss });
  await openPicker();

  await press("ArrowDown");
  await press("ArrowDown");
  await press("ArrowUp");
  await press("Enter");

  expect(fs.gitCheckout).toHaveBeenCalledWith(cwd, "alpha", null);
  expect(fs.notifyGitChanged).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onDismiss).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("dismisses without checking out the branch already selected", async () => {
  const cwd = nextCwd();
  const onClose = vi.fn();
  await render({ cwd, onClose });
  await openPicker();

  await act(async () => options()[0].click());

  expect(fs.gitCheckout).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("keeps the picker open and focuses search after a checkout error", async () => {
  const cwd = nextCwd();
  fs.gitCheckout.mockRejectedValueOnce(new Error("checkout failed"));
  const onClose = vi.fn();
  await render({ cwd, onClose });
  await openPicker();
  await type("alpha");
  await press("Enter");

  expect(picker().textContent).toContain("checkout failed");
  expect(document.activeElement).toBe(search());
  expect(onClose).not.toHaveBeenCalled();
});

it("offers a stash when changes block checkout, then closes on success", async () => {
  const cwd = nextCwd();
  fs.gitCheckout.mockRejectedValueOnce(new Error("blocked by changes"));
  fs.isCheckoutBlockedByChanges.mockReturnValue(true);
  const onClose = vi.fn();
  await render({ cwd, onClose });
  await openPicker();
  await type("alpha");
  await press("Enter");

  expect(document.body.textContent).toContain("Uncommitted changes");
  await act(async () => buttonWithText("Stash & switch").click());
  await act(async () => {});

  expect(fs.gitStash).toHaveBeenCalledWith(
    cwd,
    "WIP before switching to alpha",
  );
  expect(fs.gitCheckout).toHaveBeenCalledTimes(2);
  expect(fs.notifyGitChanged).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(document.body.textContent).not.toContain("Uncommitted changes");
});

it("cancels a blocked switch without touching the working copy", async () => {
  const cwd = nextCwd();
  fs.gitCheckout.mockRejectedValueOnce(new Error("blocked by changes"));
  fs.isCheckoutBlockedByChanges.mockReturnValue(true);
  const onClose = vi.fn();
  await render({ cwd, onClose });
  await openPicker();
  await type("alpha");
  await press("Enter");

  await act(async () => buttonWithText("Cancel").click());

  expect(fs.gitStash).not.toHaveBeenCalled();
  expect(fs.gitCommit).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("disables the trigger and labels a folder without git", async () => {
  fs.gitBranches.mockResolvedValueOnce({
    current: null,
    detached: false,
    branches: [],
  });
  const cwd = nextCwd();
  await render({ cwd, branch: undefined });

  const trigger = container.querySelector("button")!;
  expect(trigger.disabled).toBe(true);
  expect(trigger.title).toBe("No git repository");
  expect(trigger.textContent).toContain("No repo");
});

it("labels a detached head while still opening the picker", async () => {
  fs.gitBranches.mockResolvedValueOnce({
    current: "abc1234",
    detached: true,
    branches: [{ name: "main", current: false, remote: null }],
  });
  const cwd = nextCwd();
  await render({ cwd, branch: undefined });

  const trigger = container.querySelector("button")!;
  expect(trigger.textContent).toContain("detached abc1234");
  expect(trigger.disabled).toBe(false);
  expect(trigger.getAttribute("aria-label")).toBe("Branch detached abc1234");
});

it("reports surface visibility and restores on Escape", async () => {
  const cwd = nextCwd();
  const onOpenChange = vi.fn();
  const onDismiss = vi.fn();
  const onClose = vi.fn();
  await render({ cwd, onOpenChange, onDismiss, onClose });
  expect(onOpenChange).toHaveBeenLastCalledWith(false);

  await openPicker();
  expect(onOpenChange).toHaveBeenLastCalledWith(true);

  await act(async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  await act(async () => {});

  expect(onDismiss).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onOpenChange).toHaveBeenLastCalledWith(false);
});

it("resets the search and highlight each time the picker opens", async () => {
  const cwd = nextCwd();
  await render({ cwd });
  await openPicker();
  await type("alpha");
  await press("ArrowDown");

  await act(async () => options()[0].click());
  await act(async () => container.querySelector("button")!.click());
  await act(async () => {});

  expect(search().value).toBe("");
  expect(options()).toHaveLength(3);
});
