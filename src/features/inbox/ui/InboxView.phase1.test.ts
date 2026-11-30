// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { InboxView } from "./InboxView";
import {
  inboxItemKey,
  inboxListCacheKey,
  type InboxItem,
  type InboxListResult,
} from "../model/githubTasks";
import { seedInboxSeenIfNeeded } from "../model/inboxSeen";
import { saveInboxConnections, saveInboxSource } from "../model/inboxFilters";

const { listInboxItems, listListeners, subscribeInboxList } = vi.hoisted(() => {
  const listeners = new Set<
    (key: string, result: InboxListResult) => void
  >();
  return {
    listListeners: listeners,
    listInboxItems: vi.fn(),
    subscribeInboxList: vi.fn(
      (listener: (key: string, result: InboxListResult) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    ),
  };
});

vi.mock("../model/githubTasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../model/githubTasks")>()),
  listInboxItems,
  subscribeInboxList,
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockRejectedValue(new Error("No native bridge")),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isMaximized: async () => false,
    onResized: async () => () => {},
  }),
}));

let root: Root;
let container: HTMLDivElement;

function item(overrides: Partial<InboxItem> = {}): InboxItem {
  return {
    provider: "github",
    kind: "issue",
    repo: "acme/app",
    number: 42,
    title: "Phase one issue",
    url: "https://github.com/acme/app/issues/42",
    state: "open",
    updatedAt: "2030-01-15T11:59:00Z",
    labels: [],
    assignees: [],
    draft: false,
    projectPath: "/tmp/app",
    ...overrides,
  };
}

function connectGithub() {
  saveInboxConnections({
    github: true,
    gitlab: false,
    linear: false,
    jira: false,
    azuredevops: false,
  });
  saveInboxSource("github");
}

async function mount(onClose?: () => void) {
  await act(async () =>
    root.render(
      createElement(InboxView, {
        cwd: "/tmp/app",
        recents: [],
        onAsk: async () => "",
        onAskRestart: async () => "",
        onAskMount: () => {},
        onOpenIntegrations: () => {},
        onClose,
      }),
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-01-15T12:00:00Z"));
  localStorage.clear();
  vi.mocked(invoke).mockRejectedValue(new Error("No native bridge"));
  listInboxItems.mockReset();
  listListeners.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Inbox phase one", () => {
  it("keeps a provider error visible next to cached items and retries", async () => {
    connectGithub();
    const cached = item({ title: "Cached issue" });
    listInboxItems
      .mockResolvedValueOnce({
        items: [cached],
        errors: { github: "rate limit reached" },
      })
      .mockResolvedValueOnce({ items: [cached], errors: {} });
    await mount();

    expect(
      container.querySelector('button[title="Cached issue"]'),
    ).not.toBeNull();
    const banner = () =>
      [...container.querySelectorAll('[role="alert"]')].find((element) =>
        element.textContent?.includes("rate limit reached"),
      );
    expect(banner()).not.toBeUndefined();
    expect(banner()?.textContent).toContain("rate limit reached");

    const retry = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Try again",
    );
    expect(retry).not.toBeUndefined();
    await act(async () => {
      retry!.click();
      await Promise.resolve();
    });
    expect(banner()).toBeUndefined();
    expect(listInboxItems).toHaveBeenCalledTimes(2);
  });

  it("marks source tabs with unseen and error dots", async () => {
    connectGithub();
    const newest = item({
      title: "New issue",
      updatedAt: "2030-01-15T11:59:00Z",
    });
    const olderUnread = item({
      number: 43,
      url: "https://github.com/acme/app/issues/43",
      title: "Older unread issue",
      updatedAt: "2030-01-15T11:00:00Z",
    });
    seedInboxSeenIfNeeded([
      {
        key: inboxItemKey(newest),
        updatedAt: "2030-01-14T12:00:00Z",
      },
      {
        key: inboxItemKey(olderUnread),
        updatedAt: "2030-01-14T12:00:00Z",
      },
    ]);
    listInboxItems.mockResolvedValue({
      items: [newest, olderUnread],
      errors: { github: "rate limit reached" },
    });
    await mount();

    const github = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent?.includes("GitHub"),
    )!;
    expect(github.getAttribute("aria-label")).toContain("new items");
    expect(github.getAttribute("aria-label")).toContain("could not refresh");
    expect(github.querySelector(".bg-rose-400")).not.toBeNull();
  });

  it("applies a background list refresh to the open Inbox", async () => {
    connectGithub();
    const first = item({ number: 1, title: "First issue" });
    listInboxItems.mockResolvedValue({ items: [first], errors: {} });
    await mount();
    expect(
      container.querySelector('button[title="First issue"]'),
    ).not.toBeNull();

    const second = item({
      number: 2,
      title: "Second issue",
      url: "https://github.com/acme/app/issues/2",
    });
    const key = inboxListCacheKey(
      [{ path: "/tmp/app" }],
      {
        assignedToMe: false,
        state: "all",
        search: "",
        linearHiddenTeamIds: [],
        jiraHiddenProjectIds: [],
      },
    );
    await act(async () => {
      for (const listener of [...listListeners]) {
        listener(key, { items: [first, second], errors: {} });
      }
    });

    expect(
      container.querySelector('button[title="Second issue"]'),
    ).not.toBeNull();
  });

  it("does not close the Inbox on Escape from the search field", async () => {
    connectGithub();
    listInboxItems.mockResolvedValue({ items: [item()], errors: {} });
    const onClose = vi.fn();
    await mount(onClose);

    const search = container.querySelector<HTMLInputElement>(
      'input[aria-label="Filter inbox"]',
    )!;
    search.focus();
    act(() => {
      search.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
