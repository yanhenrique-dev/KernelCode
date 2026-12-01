// @vitest-environment happy-dom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ArtifactCard } from "../../artifacts/data/artifacts";
import { DEFAULT_SESSION_SIDEBAR_FILTERS } from "../../sessions/model/sessionFilters";
import { HABITS_MAX } from "../model/monoHabits";
import type { MonoLook } from "../model/mono";
import type { HabitActions } from "./MonoHabits";
import {
  MonoOverviewContent,
  type MonoOverviewChanges,
} from "./MonoOverviewContent";
import {
  MonoOverviewHeader,
  type MonoOverviewCounts,
} from "./MonoOverviewHeader";
import { MonoOverviewSearchBar } from "./MonoOverviewSearchBar";

vi.mock("./MonoChangesView", async () => {
  const { createElement } = await import("react");
  return {
    MonoChangesView: ({ sessionId }: { sessionId: string }) =>
      createElement("div", { "data-changes-mock": sessionId }),
  };
});

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = (node: ReactElement) => act(() => root.render(node));
const button = (label: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const counts = (values: Partial<MonoOverviewCounts> = {}): MonoOverviewCounts => ({
  sessions: 0,
  habits: 0,
  documents: 0,
  changes: 0,
  ...values,
});

it("names the open tab, dots changes, and returns from activity", () => {
  const onTabChange = vi.fn();
  const onNewHabit = vi.fn();
  const onClose = vi.fn();
  const header = (props: {
    tab: "sessions" | "activity" | "habits" | "changes";
    habitsCount?: number;
  }) =>
    createElement(MonoOverviewHeader, {
      counts: counts({ sessions: 3, changes: 2 }),
      habitsCount: 2,
      onNewHabit,
      onTabChange,
      onClose,
      ...props,
    });

  render(header({ tab: "sessions" }));
  const tabs = [...container.querySelectorAll('[role="tab"]')];
  expect(tabs.map((tab) => tab.getAttribute("aria-label"))).toEqual([
    "Sessions",
    "Documents",
    "Habits",
    "Changes",
  ]);
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  expect(
    tabs[0].querySelector("[data-tab-label]")?.getAttribute("data-tab-label"),
  ).toBe("open");
  expect(
    tabs[1].querySelector("[data-tab-label]")?.getAttribute("data-tab-label"),
  ).toBe("closed");
  expect(tabs[0].textContent).toContain("3");
  expect(tabs[3]?.querySelector("[data-changes-dot]")).not.toBeNull();

  act(() => button("Show activity").click());
  expect(onTabChange).toHaveBeenLastCalledWith("activity");
  render(header({ tab: "activity" }));
  act(() => button("Hide activity").click());
  expect(onTabChange).toHaveBeenLastCalledWith("sessions");

  render(header({ tab: "changes" }));
  expect(container.querySelector("[data-changes-dot]")).toBeNull();

  render(header({ tab: "habits" }));
  const add = button("New habit");
  expect(add.getAttribute("aria-disabled")).toBe("false");
  act(() => add.click());
  expect(onNewHabit).toHaveBeenCalledOnce();

  render(header({ tab: "habits", habitsCount: HABITS_MAX }));
  const full = button(`At most ${HABITS_MAX} habits`);
  expect(full.getAttribute("aria-disabled")).toBe("true");
  act(() => full.click());
  expect(onNewHabit).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
});

it("clears the session search on Escape only when it has text", () => {
  const onQueryChange = vi.fn();
  const search = (query: string) =>
    createElement(MonoOverviewSearchBar, {
      query,
      onQueryChange,
      filters: DEFAULT_SESSION_SIDEBAR_FILTERS,
      onFiltersChange: vi.fn(),
      harnesses: [],
    });

  render(search("bug"));
  const input = container.querySelector("input")!;
  act(() => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(onQueryChange).toHaveBeenCalledWith("");

  onQueryChange.mockClear();
  render(search(""));
  act(() => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(onQueryChange).not.toHaveBeenCalled();
});

it("keeps changes mounted once visited and opens documents newest first", () => {
  const onOpenDocument = vi.fn();
  const onOpenSession = vi.fn();
  const actions: HabitActions = {
    runNow: vi.fn(),
    toggle: vi.fn(),
    remove: vi.fn(),
  };
  const agent: MonoLook = {
    name: "MonoInvader",
    mascot: "invader",
    color: "#ffffff",
    projects: [],
  };
  const changes: MonoOverviewChanges = {
    sessionId: "session-1",
    cwd: "/repo",
    totals: null,
    request: {},
    projects: [],
  };
  const documents: ArtifactCard[] = [
    { id: "doc-1", kind: "document", title: "First plan" },
    { id: "doc-2", kind: "document", title: "Second plan" },
  ];
  const content = (overrides: {
    tab: "sessions" | "changes" | "documents";
    documents?: readonly ArtifactCard[];
  }) =>
    createElement(MonoOverviewContent, {
      tabLabel: "Overview",
      agent,
      launches: [],
      sessions: [],
      query: "",
      filters: DEFAULT_SESSION_SIDEBAR_FILTERS,
      onOpenSession,
      habits: undefined,
      actions,
      onOpenHabit: vi.fn(),
      documents: [],
      onOpenDocument,
      changes,
      ...overrides,
    });

  const changesHost = () =>
    container.querySelector('[data-changes-mock="session-1"]')?.parentElement ??
    null;

  render(content({ tab: "sessions" }));
  const sessions = container.querySelector<HTMLElement>(
    '[data-mono-overview="sessions"]',
  )!;
  expect(sessions.textContent).toContain("MonoInvader");
  expect(changesHost()).toBeNull();

  render(content({ tab: "changes" }));
  const changesPanel = changesHost()!;
  expect(changesPanel.hasAttribute("hidden")).toBe(false);
  expect(sessions.hasAttribute("hidden")).toBe(true);

  render(content({ tab: "sessions" }));
  expect(changesHost()).toBe(changesPanel);
  expect(changesPanel.hasAttribute("hidden")).toBe(true);

  render(content({ tab: "documents", documents }));
  expect(
    [...container.querySelectorAll("[data-mono-document]")].map((row) =>
      row.getAttribute("data-mono-document"),
    ),
  ).toEqual(["doc-2", "doc-1"]);
  act(() => button("Open document Second plan").click());
  expect(onOpenDocument).toHaveBeenCalledWith("doc-2");
  expect(onOpenSession).not.toHaveBeenCalled();
});
