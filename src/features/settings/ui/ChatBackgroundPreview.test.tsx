// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChatBackgroundPreview } from "./ChatBackgroundPreview";
import { ChatBackgroundCard } from "./AppearancePage";
import { useChatBackgroundPreviewEffect } from "./useChatBackgroundPreviewEffect";
import type { NewThreadBackgroundEffect } from "../model/appearance";

vi.mock("../model/appearanceBridge", async (original) => ({
  ...(await original<typeof import("../model/appearanceBridge")>()),
  chatBackgroundAssetUrl: vi.fn(() => "asset://wallpaper.png"),
}));

const prepared = vi.hoisted(() => ({
  prepare: vi.fn(
    async (
      _sourceKey: string,
      _src: string,
      _effect: NewThreadBackgroundEffect,
      _light: boolean,
      _options?: {
        maxSide?: number;
        params?: Record<string, number | string>;
      },
    ) => new Blob(["preview"]),
  ),
}));

vi.mock("../model/newThreadBackgroundEffects", async (original) => ({
  ...(await original<typeof import("../model/newThreadBackgroundEffects")>()),
  prepareNewThreadBackgroundEffect: prepared.prepare,
}));

let container: HTMLDivElement;
let root: Root;

function mount(node: Parameters<typeof createElement>[0]) {
  act(() => root.render(createElement(node)));
}

const previewParams = { scale: 4, threshold: 0.7 };

function PreviewHarness() {
  const image = useChatBackgroundPreviewEffect(
    "asset://wallpaper.png?v=1",
    "dither",
    undefined,
    previewParams,
  );
  return createElement(ChatBackgroundPreview, {
    mode: "empty",
    image: image ?? undefined,
    effect: "dither",
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "en");
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:preview-effect"),
    revokeObjectURL: vi.fn(),
  });
  prepared.prepare.mockClear().mockResolvedValue(new Blob(["preview"]));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("renders a small local effect image for a wallpaper with dither", async () => {
  await act(async () => {
    mount(PreviewHarness);
    await Promise.resolve();
  });

  expect(prepared.prepare).toHaveBeenCalled();
  const options = prepared.prepare.mock.calls[0][4];
  expect(options?.maxSide).toBeLessThanOrEqual(512);
  expect(options?.params).toEqual(previewParams);
  expect(container.querySelector('[data-chat-bg-stage="chat"]')).not.toBeNull();
  expect(container.innerHTML).toContain("blob:preview-effect");
});

it("does not leave the Effects tab on the raw image preview", async () => {
  const noop = () => {};
  const background = {
    path: "/projects/wallpaper.png",
    source: { kind: "image" },
    effect: "dither",
    effectParams: {},
    adjust: { blur: 0, brightness: 1, contrast: 1, saturation: 1, tint: undefined, vignette: 0, grain: 0 },
    layout: { fit: "cover", zoom: 100, focal: { x: 0.5, y: 0.5 }, mirror: false },
    emptyOpacity: 0.42,
    sessionOpacity: 0.42,
    fade: 0.3,
    scope: "empty",
    fixedOnSplit: false,
    busy: false,
    error: null,
    onChoose: noop,
    onClear: noop,
    onRemove: noop,
    onReload: noop,
    onEffect: noop,
    onEffectParam: noop,
    onEffectParamStart: noop,
    onEffectParamEnd: noop,
    onEffectReset: noop,
    onAdjust: noop,
    onAdjustStart: noop,
    onAdjustEnd: noop,
    onFit: noop,
    onZoom: noop,
    onFocal: noop,
    onMirror: noop,
    onEmptyOpacity: noop,
    onSessionOpacity: noop,
    onFade: noop,
    onScope: noop,
    onFixedOnSplit: noop,
    onSource: noop,
  };
  await act(async () => {
    root.render(
      createElement(ChatBackgroundCard, {
        appearance: { background } as never,
      }),
    );
    await Promise.resolve();
  });

  const effectsTab = container.querySelector<HTMLButtonElement>(
    "#chat-background-tab-effects",
  );
  expect(effectsTab).not.toBeNull();
  await act(async () => {
    effectsTab!.click();
    await Promise.resolve();
  });

  expect(container.querySelector('[data-chat-bg-stage="chat"]')).not.toBeNull();
  expect(container.querySelector('[data-chat-bg-stage="image"]')).toBeNull();
});

it("uses the chat stage with the prepared image instead of the raw photo", () => {
  mount(() =>
    createElement(ChatBackgroundPreview, {
      mode: "empty",
      original: "asset://wallpaper.png",
      image: "blob:preview-effect",
      effect: "dither",
    }),
  );

  expect(container.querySelector('[data-chat-bg-stage="chat"]')).not.toBeNull();
  expect(container.querySelector('[data-chat-bg-stage="image"]')).toBeNull();
});

it("keeps the original image in the stage while the effect render is pending", async () => {
  let resolveRender!: (blob: Blob) => void;
  prepared.prepare.mockImplementation(
    () =>
      new Promise<Blob>((resolve) => {
        resolveRender = resolve;
      }),
  );
  act(() => mount(PreviewHarness));

  expect(container.querySelector('[data-chat-bg-stage="chat"]')).not.toBeNull();
  expect(container.innerHTML).toContain("asset://wallpaper.png?v=1");
  expect(container.innerHTML).not.toContain("blob:preview-effect");

  await act(async () => {
    resolveRender(new Blob(["preview"]));
    await Promise.resolve();
  });

  expect(container.innerHTML).toContain("blob:preview-effect");
});

it("paints the preview image as a valid CSS background-image", () => {
  mount(() =>
    createElement(ChatBackgroundPreview, {
      mode: "empty",
      image: "blob:preview-effect",
      effect: "dither",
    }),
  );

  const layer = container.querySelector<HTMLElement>(
    '[data-chat-bg-chat] .chat-background-fade',
  )!;
  const value = layer.style.getPropertyValue("--chat-background-image");
  expect(value).toContain("url(");
  expect(value).toContain("blob:preview-effect");
});

it("keeps a gradient source as-is instead of wrapping it in url()", () => {
  mount(() =>
    createElement(ChatBackgroundPreview, {
      mode: "empty",
      image: "linear-gradient(red, blue)",
      effect: "dither",
    }),
  );

  const layer = container.querySelector<HTMLElement>(
    '[data-chat-bg-chat] .chat-background-fade',
  )!;
  expect(layer.style.getPropertyValue("--chat-background-image")).toBe(
    "linear-gradient(red, blue)",
  );
});
