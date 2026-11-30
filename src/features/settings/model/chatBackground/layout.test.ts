import { describe, expect, it } from "vitest";
import {
  BACKGROUND_LAYOUT_DEFAULT,
  backgroundPosition,
  backgroundRepeatForFit,
  backgroundSizeForFit,
  chatBackgroundLayoutStyle,
} from "./layout";

describe("background layout", () => {
  it("maps each fit to the CSS contract", () => {
    expect(backgroundSizeForFit("cover")).toBe("cover");
    expect(backgroundSizeForFit("contain")).toBe("contain");
    expect(backgroundSizeForFit("fill")).toBe("100% 100%");
    expect(backgroundSizeForFit("tile")).toBe("auto");
    expect(backgroundSizeForFit("center")).toBe("auto");
    expect(backgroundRepeatForFit("tile")).toBe("repeat");
    expect(backgroundRepeatForFit("cover")).toBe("no-repeat");
    expect(backgroundRepeatForFit("center")).toBe("no-repeat");
  });

  it("formats the focal point as a rounded percentage", () => {
    expect(backgroundPosition({ x: 0, y: 1 })).toBe("0% 100%");
    expect(backgroundPosition({ x: 0.1234, y: 0.9876 })).toBe("12.34% 98.76%");
    expect(backgroundPosition({ x: 2, y: -1 })).toBe("100% 0%");
  });

  it("falls back to the center for missing focal values", () => {
    expect(backgroundPosition({} as never)).toBe("50% 50%");
    expect(backgroundPosition(undefined as never)).toBe("50% 50%");
  });

  it("keeps the default CSS variables identical to the old layer", () => {
    expect(chatBackgroundLayoutStyle()).toEqual({
      "--chat-background-size": "cover",
      "--chat-background-position": "50% 50%",
      "--chat-background-repeat": "no-repeat",
      "--chat-background-zoom": "1",
      "--chat-background-transform": "scale(1)",
    });
  });

  it("clamps zoom and folds the mirror into the transform", () => {
    expect(
      chatBackgroundLayoutStyle({
        ...BACKGROUND_LAYOUT_DEFAULT,
        zoom: 9,
      })["--chat-background-transform"],
    ).toBe("scale(4)");
    expect(
      chatBackgroundLayoutStyle({
        ...BACKGROUND_LAYOUT_DEFAULT,
        zoom: 0.1,
      })["--chat-background-zoom"],
    ).toBe("1");
    expect(
      chatBackgroundLayoutStyle({
        ...BACKGROUND_LAYOUT_DEFAULT,
        zoom: 2,
        mirror: true,
      })["--chat-background-transform"],
    ).toBe("scaleX(-1) scale(2)");
  });
});
