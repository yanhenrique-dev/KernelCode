// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BackgroundAdjust } from "../model/chatBackground/config";
import { ChatBackgroundAdjustControls } from "./ChatBackgroundImageControls";

let container: HTMLDivElement;
let root: Root;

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
  vi.unstubAllGlobals();
});

it("sends an explicit undefined tint when the adjustments are reset", () => {
  const onAdjust = vi.fn<(patch: BackgroundAdjust) => void>();
  act(() =>
    root.render(
      createElement(ChatBackgroundAdjustControls, {
        adjust: {
          blur: 4,
          brightness: 1.1,
          contrast: 0.9,
          saturation: 1.2,
          tint: { color: "#112233", amount: 0.5 },
          vignette: 0.3,
          grain: 0.2,
        },
        onAdjust,
        onAdjustStart: vi.fn(),
        onAdjustEnd: vi.fn(),
      }),
    ),
  );

  const reset = container.querySelector<HTMLButtonElement>(
    'button[aria-label="Restore defaults for Image adjustments"]',
  );
  expect(reset).not.toBeNull();
  act(() => reset!.click());

  expect(onAdjust).toHaveBeenCalledTimes(1);
  const patch = onAdjust.mock.calls[0][0];
  expect("tint" in patch).toBe(true);
  expect(patch.tint).toBeUndefined();
  expect(patch).toMatchObject({
    blur: 0,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    vignette: 0,
    grain: 0,
  });
});
