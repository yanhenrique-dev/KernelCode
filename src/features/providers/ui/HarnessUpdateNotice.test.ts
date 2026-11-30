// @vitest-environment happy-dom
import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessUpdateNotice } from "./HarnessUpdateNotice";

let claimed = false;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (command: string) => {
    if (command === "harness_update_check_claim") {
      const first = !claimed;
      claimed = true;
      return first;
    }
    if (command === "harness_latest_version") return "2.0.15";
    throw new Error(`unexpected ${command}`);
  }),
}));
vi.mock("../../../integrations/harness/core/availability", () => ({
  probeHarnessAvailability: vi.fn(async () => undefined),
  isHarnessAvailable: (id: string) => id === "opencode",
}));
let installed = "2.0.9";
vi.mock("../../../integrations/harness/core/child", () => ({
  inspectHarnessBinary: vi.fn(async () => ({
    path: "/bin/opencode",
    version: installed,
  })),
  updateHarnessCli: vi.fn(async () => {
    installed = "2.0.15";
  }),
}));
vi.mock("../../sessions/model/models", () => ({
  isPickerProviderVisible: () => true,
}));
const refreshHarnessCatalogs = vi.fn(async () => undefined);
vi.mock("../../../integrations/harness/core/registry", () => ({
  refreshHarnessCatalogs: (...args: unknown[]) =>
    refreshHarnessCatalogs(...(args as [])),
}));
const eventListeners = new Set<(event: { payload: unknown }) => void>();
const emit = vi.fn(async (_event: string, payload: unknown) => {
  eventListeners.forEach((listener) => listener({ payload }));
});
vi.mock("@tauri-apps/api/event", () => ({
  emit: (event: string, payload: unknown) => emit(event, payload),
  listen: vi.fn(
    async (_event: string, listener: (event: { payload: unknown }) => void) => {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    },
  ),
}));
vi.mock("../../sessions/ui/HarnessIcon", () => ({ HarnessIcon: () => null }));

describe("HarnessUpdateNotice", () => {
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    claimed = false;
    installed = "2.0.9";
    eventListeners.clear();
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });
  afterEach(() => {
    const mounted = root;
    root = null;
    if (mounted) act(() => mounted.unmount());
    vi.unstubAllGlobals();
  });

  it("survives a StrictMode remount and updates from the card", async () => {
    const container = document.createElement("div");
    const created = createRoot(container);
    root = created;
    await act(async () => {
      created.render(
        createElement(StrictMode, null, createElement(HarnessUpdateNotice)),
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const notice = document.body.querySelector(
      '[aria-label="Harness updates"]',
    );
    expect(notice?.textContent).toContain("OpenCode");
    expect(notice?.textContent).toContain("2.0.9 → 2.0.15");

    if (!notice) throw new Error("Harness update notice was not rendered");
    const update = Array.from(notice.querySelectorAll("button")).find(
      (button) => button.textContent === "Update",
    );
    if (!update) throw new Error("Update button was not rendered");
    await act(async () => {
      update.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(notice?.textContent).toContain("Updated to 2.0.15");
    expect(refreshHarnessCatalogs).toHaveBeenCalledWith(["opencode"], {
      force: true,
    });
    expect(refreshHarnessCatalogs).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith("harness-updated", {
      harness: "opencode",
      source: expect.any(String),
    });
    expect(notice?.textContent).toContain("Model picker refreshed");
    await act(async () => {
      await emit("harness-updated", {
        harness: "opencode",
        source: "other-window",
      });
    });
    expect(refreshHarnessCatalogs).toHaveBeenCalledTimes(2);
    expect(refreshHarnessCatalogs).toHaveBeenLastCalledWith(["opencode"], {
      force: true,
    });
  });
});
