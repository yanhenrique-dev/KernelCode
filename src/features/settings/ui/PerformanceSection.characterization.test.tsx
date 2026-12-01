// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PerformanceSection } from "./PerformanceSection";
import type {
  AppliedSwitch,
  PerformanceSnapshot,
  RenderHostInfo,
} from "../data/performance";
import type { FrameSummary, GpuProbe } from "../model/gpuDiagnostics";

const mocks = vi.hoisted(() => ({
  snapshot: null as unknown,
  host: { sessionType: null, desktop: null } as unknown,
  applied: [] as unknown,
  probe: null as unknown,
  measure: vi.fn(async () => null as unknown),
  save: vi.fn(async () => {}),
  copy: vi.fn(async () => {}),
  relaunch: vi.fn(async () => {}),
}));

vi.mock("../data/performance", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data/performance")>();
  return {
    ...actual,
    loadPerformanceSnapshot: async () => mocks.snapshot,
    loadAppliedPerformanceSwitches: async () => mocks.applied,
    loadRenderHostInfo: async () => mocks.host,
    savePerformancePrefs: mocks.save,
  };
});

vi.mock("../data/visualEffects", () => ({
  loadVisualEffectsPreference: () => "full",
  subscribeVisualEffects: () => () => {},
}));

vi.mock("../../../platform/tauri/clipboard", () => ({
  copyText: mocks.copy,
}));

vi.mock("../../../platform/tauri/updater", () => ({
  relaunch: mocks.relaunch,
}));

vi.mock("../model/gpuDiagnostics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../model/gpuDiagnostics")>();
  return {
    ...actual,
    probeGpuRenderer: () => mocks.probe,
    measureFrameRate: mocks.measure,
  };
});

const PROBE: GpuProbe = {
  webgl: true,
  vendor: "Intel",
  renderer: "Mesa Intel",
  software: false,
};

const HOST: RenderHostInfo = { sessionType: "wayland", desktop: "GNOME" };

const APPLIED: AppliedSwitch[] = [
  { key: "WEBKIT_DISABLE_DMABUF_RENDERER", value: "1", source: "app" },
  { key: "WEBKIT_FORCE_VBLANK", value: "0", source: "environment" },
];

const SUMMARY: FrameSummary = {
  fps: 58.7,
  p95Ms: 17.2,
  slowFrames: 2,
  frames: 120,
};

function snapshot(
  current: PerformanceSnapshot["current"],
  boot: PerformanceSnapshot["boot"],
): PerformanceSnapshot {
  return { current, boot };
}

const DEFAULT_PREFS = {
  hardwareAcceleration: true,
  disableDmabufRenderer: false,
  forceVblankTimer: false,
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.snapshot = snapshot({ ...DEFAULT_PREFS }, { ...DEFAULT_PREFS });
  mocks.host = HOST;
  mocks.applied = APPLIED;
  mocks.probe = PROBE;
  mocks.measure.mockReset();
  mocks.measure.mockResolvedValue(SUMMARY);
  mocks.save.mockClear();
  mocks.copy.mockClear();
  mocks.relaunch.mockReset();
  mocks.relaunch.mockResolvedValue(undefined);
  Object.defineProperty(window.screen, "width", {
    value: 1920,
    configurable: true,
  });
  Object.defineProperty(window.screen, "height", {
    value: 1080,
    configurable: true,
  });
  Object.defineProperty(window, "devicePixelRatio", {
    value: 1.5,
    configurable: true,
  });
  Object.defineProperty(navigator, "userAgent", {
    value: "Mozilla/5.0 (X11) WebKitGTK/2.53.4",
    configurable: true,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render() {
  await act(async () => {
    root.render(createElement(PerformanceSection));
  });
  // Let the prefs, host and applied-switch promises settle.
  await act(async () => {});
}

function button(label: string): HTMLButtonElement {
  const found = Array.from(
    container.querySelectorAll<HTMLButtonElement>("button"),
  ).find((candidate) => candidate.textContent?.trim() === label);
  expect(found, `button "${label}"`).toBeDefined();
  return found!;
}

describe("PerformanceSection characterization", () => {
  it("keeps the card, row order, labels and diagnostics payload", async () => {
    await render();

    expect(
      Array.from(container.querySelectorAll("[data-setting-id]")).map(
        (element) => element.getAttribute("data-setting-id"),
      ),
    ).toEqual([
      "performance-gpu",
      "hardware-acceleration",
      "disable-dmabuf-renderer",
      "force-vblank-timer",
    ]);
    expect(container.querySelector("h2")?.textContent).toBe(
      "Performance and GPU",
    );
    expect(container.textContent).toContain("Acceleration active");
    expect(container.textContent).toContain("Mesa Intel");

    const hardware = container.querySelector(
      '[data-setting-id="hardware-acceleration"]',
    )!;
    expect(hardware.textContent).toContain("Accelerated composition");
    expect(hardware.textContent).toContain("Applies after a restart.");
    expect(
      hardware.querySelector('[role="radiogroup"]')?.getAttribute("aria-label"),
    ).toBe("Accelerated composition");
    expect(
      Array.from(hardware.querySelectorAll('[role="radio"]')).map(
        (element) => element.textContent,
      ),
    ).toEqual(["Automatic", "Disabled"]);

    const dmabuf = container.querySelector(
      '[data-setting-id="disable-dmabuf-renderer"]',
    )!;
    expect(dmabuf.textContent).toContain("DMA-BUF renderer");
    expect(dmabuf.textContent).toContain("zero-copy video buffer");
    expect(dmabuf.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe(
      "true",
    );

    const vblank = container.querySelector(
      '[data-setting-id="force-vblank-timer"]',
    )!;
    expect(vblank.textContent).toContain("Frame pacing");
    expect(
      Array.from(vblank.querySelectorAll('[role="radio"]')).map(
        (element) => element.textContent,
      ),
    ).toEqual(["Automatic", "Timer"]);

    // Four stats in order: session, screen, scale, effects.
    expect(
      Array.from(container.querySelectorAll("dl dt")).map(
        (element) => element.textContent,
      ),
    ).toEqual(["Session", "Screen", "Scale", "Effects"]);
    expect(
      Array.from(container.querySelectorAll("dl dd")).map(
        (element) => element.textContent,
      ),
    ).toEqual(["Wayland", "1920 × 1080", "1.5×", "Full"]);

    expect(container.textContent).toContain("WebKit switches applied");
    expect(container.textContent).toContain(
      "WEBKIT_DISABLE_DMABUF_RENDERER=1app",
    );
    expect(container.textContent).toContain("WEBKIT_FORCE_VBLANK=0environment");
    expect(container.textContent).not.toContain("1 change awaits a restart");

    await act(async () => button("Test rendering").click());
    expect(mocks.measure).toHaveBeenCalledTimes(1);
    expect(button("Test again")).toBeDefined();
    expect(container.textContent).toContain("58.7");
    expect(container.textContent).toContain("p95 17.2 ms");
    expect(
      container.querySelector('[role="status"]')?.textContent,
    ).toBe("58.7 fps · p95 17.2 ms · 2 slow frames");

    await act(async () => button("Copy diagnostics").click());
    expect(mocks.copy).toHaveBeenCalledTimes(1);
    expect(mocks.copy).toHaveBeenCalledWith(
      [
        "KernelCode · GPU diagnostics",
        "renderer: Mesa Intel",
        "vendor: Intel",
        "webgl: true",
        "software: false",
        "session: wayland",
        "desktop: GNOME",
        "screen: 1920x1080 @ 1.5x",
        "fps: 58.7",
        "p95: 17.2 ms",
        "switches: WEBKIT_DISABLE_DMABUF_RENDERER=1 (app), WEBKIT_FORCE_VBLANK=0 (environment)",
      ].join("\n"),
    );
    expect(button("Copied")).toBeDefined();
  });

  it("keeps the fallback and error states", async () => {
    mocks.probe = { ...PROBE, renderer: null };
    mocks.applied = [];
    mocks.copy.mockRejectedValueOnce(new Error("no clipboard"));
    await render();

    expect(container.textContent).toContain(
      "The WebKit renderer is not exposed",
    );
    expect(container.textContent).toContain("WebKit in use: default");
    await act(async () => button("Copy diagnostics").click());
    expect(button("Copy failed")).toBeDefined();

    mocks.save.mockRejectedValueOnce(new Error("disk full"));
    const hardware = container.querySelector(
      '[data-setting-id="hardware-acceleration"]',
    )!;
    const off = Array.from(
      hardware.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ).find((candidate) => candidate.textContent === "Disabled")!;
    await act(async () => off.click());

    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "Could not save this setting. disk full",
    );
    expect(
      Array.from(
        hardware.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
      ).find((candidate) => candidate.getAttribute("aria-checked") === "true")
        ?.textContent,
    ).toBe("Automatic");
  });

  it("keeps the compatibility, pending, discard and restart flows", async () => {
    mocks.snapshot = snapshot(
      {
        hardwareAcceleration: false,
        disableDmabufRenderer: false,
        forceVblankTimer: false,
      },
      {
        hardwareAcceleration: true,
        disableDmabufRenderer: false,
        forceVblankTimer: false,
      },
    );
    mocks.probe = { ...PROBE, software: true, renderer: "llvmpipe" };
    mocks.relaunch.mockRejectedValueOnce(new Error("nope"));
    await render();

    expect(container.textContent).toContain("Software rendering");
    expect(container.textContent).toContain(
      "Try the compatibility preset before tuning switches one by one.",
    );
    expect(container.textContent).toContain("1 change awaits a restart");
    expect(container.textContent).toContain(
      "Accelerated composition: Disabled",
    );
    expect(container.textContent).toContain("The running app keeps the current values");

    await act(async () => button("Apply compatibility preset").click());
    expect(mocks.save).toHaveBeenLastCalledWith(
      {
        hardwareAcceleration: false,
        disableDmabufRenderer: true,
        forceVblankTimer: true,
      },
      {
        hardwareAcceleration: false,
        disableDmabufRenderer: false,
        forceVblankTimer: false,
      },
    );
    expect(container.textContent).toContain("3 changes await a restart");
    expect(container.textContent).toContain("DMA-BUF renderer: Off");
    expect(container.textContent).toContain("Frame pacing: Timer");

    await act(async () => button("Restart now").click());
    expect(mocks.relaunch).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(
      "Could not restart. Quit KernelCode and open it again.",
    );

    await act(async () => button("Discard").click());
    expect(mocks.save).toHaveBeenLastCalledWith(
      { ...DEFAULT_PREFS },
      {
        hardwareAcceleration: false,
        disableDmabufRenderer: true,
        forceVblankTimer: true,
      },
    );
    expect(container.textContent).not.toContain("awaits a restart");
    expect(container.textContent).not.toContain("await a restart");
  });
});
