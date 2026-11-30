// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  RATE_LIMIT_MIN_REFETCH_MS,
  RATE_LIMIT_POLL_MS,
  type ProviderRateLimits,
} from "../../providers/model/rateLimits";
import { UsageChips } from "./UsageFooter";

const mocks = vi.hoisted(() => ({
  loadRateLimits: vi.fn(async () => undefined),
  snapshot: { current: null as ProviderRateLimits | null },
}));

vi.mock("../../providers/model/rateLimitsCache", () => ({
  getCachedRateLimits: () => mocks.snapshot.current,
  loadRateLimits: mocks.loadRateLimits,
  useCachedRateLimits: () => mocks.snapshot.current,
}));

function limits(overrides: Partial<ProviderRateLimits>): ProviderRateLimits {
  return {
    provider: "opencode",
    session: null,
    weekly: null,
    monthly: null,
    updatedAt: 1_000,
    error: null,
    status: "idle",
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.useFakeTimers();
  mocks.loadRateLimits.mockClear();
  mocks.snapshot.current = limits({});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("retries a transient disconnect instead of hiding the chip", () => {
  mocks.snapshot.current = limits({
    status: "unavailable",
    error: "OpenCode Go not connected",
    retryable: true,
  });
  act(() =>
    root.render(createElement(UsageChips, { providers: ["opencode"] })),
  );

  expect(mocks.loadRateLimits).toHaveBeenCalledWith("opencode");
  expect(container.querySelector("button")).not.toBeNull();

  act(() => vi.advanceTimersByTime(1_000));
  expect(mocks.loadRateLimits).toHaveBeenCalledWith(
    "opencode",
    "default",
    true,
  );
});

it("keeps a workspace without Go hidden", () => {
  mocks.snapshot.current = limits({
    status: "unavailable",
    error: "No OpenCode Go subscription",
  });
  act(() =>
    root.render(createElement(UsageChips, { providers: ["opencode"] })),
  );

  expect(container.querySelector("button")).toBeNull();
  act(() => vi.advanceTimersByTime(30_000));
  expect(mocks.loadRateLimits).toHaveBeenCalledTimes(1);
});

it("polls usage while the footer is visible", () => {
  mocks.snapshot.current = limits({
    status: "ok",
    updatedAt: Date.now(),
    session: { usedPercent: 10, windowMinutes: 300, resetsAt: null },
  });
  act(() =>
    root.render(createElement(UsageChips, { providers: ["opencode"] })),
  );
  mocks.loadRateLimits.mockClear();

  act(() => vi.advanceTimersByTime(RATE_LIMIT_POLL_MS));

  expect(mocks.loadRateLimits).toHaveBeenCalledWith(
    "opencode",
    "default",
    true,
  );
});

it("refreshes a stale snapshot when the popover opens", () => {
  mocks.snapshot.current = limits({
    status: "ok",
    updatedAt: Date.now() - RATE_LIMIT_MIN_REFETCH_MS - 1,
    session: { usedPercent: 10, windowMinutes: 300, resetsAt: null },
  });
  act(() =>
    root.render(createElement(UsageChips, { providers: ["opencode"] })),
  );
  mocks.loadRateLimits.mockClear();

  act(() => container.querySelector<HTMLButtonElement>("button")!.click());

  expect(mocks.loadRateLimits).toHaveBeenCalledWith(
    "opencode",
    "default",
    true,
  );
});

it("no longer renders a manual refresh button next to the numbers", () => {
  act(() => root.render(createElement(UsageChips, { providers: ["opencode"] })));

  expect(
    container.querySelector('button[aria-label="Refresh usage"]'),
  ).toBeNull();
  expect(
    container.querySelector('button[aria-label="Atualizar uso"]'),
  ).toBeNull();
});
