// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TasksPane } from "./TasksPane";
import type { ShellHistoryEntry } from "../model/shellHistory";

let container: HTMLDivElement;
let root: Root;

function entry(id: string, command: string): ShellHistoryEntry {
  return { id, command, status: "completed" };
}

function pane(history: ShellHistoryEntry[]) {
  return createElement(TasksPane, {
    cwd: "/repo",
    sessionId: "s1",
    tasks: [],
    history,
    historyLoading: false,
    historyLoaded: true,
    historyEnabled: true,
    unreachable: false,
    onClearFinished: () => undefined,
    onRemove: () => undefined,
    onRefreshHistory: () => undefined,
  });
}

async function render(history: ShellHistoryEntry[]) {
  await act(async () => root.render(pane(history)));
}

function buttonStartingWith(text: string): HTMLButtonElement {
  return [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.startsWith(text),
  )!;
}

async function showFinished(count: number) {
  await act(async () => {
    buttonStartingWith(`Show ${count} finished`).click();
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it("opens on what is running, not on the finished list", async () => {
  await render([entry("c1", "pnpm test")]);
  expect(container.textContent).toContain("Nothing running right now");
  expect(container.textContent).toContain("Finished · 1");
  expect(container.textContent).not.toContain("pnpm test");
});

it("reveals the finished commands when asked", async () => {
  await render([entry("c1", "pnpm test")]);
  await showFinished(1);
  expect(container.textContent).toContain("pnpm test");
});

it("keeps cleared commands hidden after the pane is reopened", async () => {
  await render([entry("c1", "pnpm test")]);
  await showFinished(1);
  await act(async () => buttonStartingWith("Clear finished").click());
  expect(container.textContent).not.toContain("pnpm test");
  expect(container.textContent).not.toContain("Finished · 1");

  // Closing the tab unmounts the pane; reopening reads the transcript again.
  await act(async () => root.unmount());
  root = createRoot(container);
  await render([entry("c1", "pnpm test")]);

  expect(container.textContent).not.toContain("pnpm test");
  expect(container.textContent).toContain("No commands from this session yet");
});

it("shows a new run of the same command after a clear", async () => {
  await render([entry("c1", "pnpm test")]);
  await showFinished(1);
  await act(async () => buttonStartingWith("Clear finished").click());

  await render([entry("c1", "pnpm test"), entry("c2", "pnpm test")]);
  await showFinished(1);
  expect(container.textContent).toContain("pnpm test");
});

it("searches both sections and opens the finished one", async () => {
  await render([entry("c1", "pnpm test"), entry("c2", "cargo clippy")]);
  const search = container.querySelector<HTMLInputElement>("input[type=search]")!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    setter?.call(search, "clippy");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(container.textContent).toContain("cargo clippy");
  expect(container.textContent).not.toContain("pnpm test");
});
