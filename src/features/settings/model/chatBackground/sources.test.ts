import { describe, expect, it } from "vitest";
import {
  CHAT_BACKGROUND_PRESETS,
  backgroundSourceCss,
  presetSource,
} from "./sources";

describe("background sources", () => {
  it("paints solid colors and every gradient shape", () => {
    expect(backgroundSourceCss({ kind: "color", value: "#123456" })).toBe(
      "linear-gradient(#123456, #123456)",
    );
    expect(
      backgroundSourceCss({
        kind: "gradient",
        type: "linear",
        angle: 160,
        stops: [
          { at: 0, color: "#000000" },
          { at: 1, color: "#ffffff" },
        ],
      }),
    ).toBe("linear-gradient(160deg, #000000 0%, #ffffff 100%)");
    expect(
      backgroundSourceCss({
        kind: "gradient",
        type: "radial",
        angle: 0,
        stops: [{ at: 0, color: "#000000" }],
      }),
    ).toBe("radial-gradient(circle at 50% 50%, #000000 0%)");
    const mesh = backgroundSourceCss({
      kind: "gradient",
      type: "mesh",
      angle: 0,
      stops: [
        { at: 0, color: "#000000" },
        { at: 1, color: "#ffffff" },
      ],
    });
    expect(mesh).toContain("radial-gradient(circle at 18% 22%");
    expect(mesh).toContain("radial-gradient(circle at 82% 28%");
    expect(mesh?.endsWith("linear-gradient(#000000, #000000)")).toBe(true);
  });

  it("resolves presets and drops unknown ids", () => {
    for (const preset of CHAT_BACKGROUND_PRESETS) {
      expect(presetSource(preset.id)).not.toBeNull();
      expect(
        backgroundSourceCss({ kind: "preset", id: preset.id }),
      ).not.toBeNull();
    }
    expect(presetSource("missing")).toBeNull();
    expect(backgroundSourceCss({ kind: "preset", id: "missing" })).toBeNull();
  });

  it("returns no CSS for images and none", () => {
    expect(backgroundSourceCss({ kind: "image", path: "/a.png" })).toBeNull();
    expect(backgroundSourceCss({ kind: "none" })).toBeNull();
    expect(backgroundSourceCss(null)).toBeNull();
  });
});
