// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { t } from "../../../shared/lib/locale";
import {
  isWebKit254,
  suggestCompatibilityPreset,
  webkitGtkVersion,
  type GpuProbe,
} from "../model/gpuDiagnostics";
import {
  compatibilityPrefs,
  dmaBufDescriptionKey,
} from "./PerformanceSection";

const probe = (software: boolean): GpuProbe => ({
  webgl: true,
  vendor: "test",
  renderer: software ? "llvmpipe" : "GPU",
  software,
});

describe("WebKitGTK 2.54 compatibility", () => {
  it("parses the version and changes the advice only at 2.54", () => {
    expect(webkitGtkVersion("Mozilla/5.0 WebKitGTK/2.53.4")).toBe("2.53.4");
    expect(webkitGtkVersion("Mozilla/5.0")).toBeNull();
    expect(isWebKit254("2.53.4")).toBe(false);
    expect(isWebKit254("2.54.0")).toBe(true);
    expect(isWebKit254("3.0.0")).toBe(true);
    expect(isWebKit254(null)).toBe(false);
  });

  it("shows version-specific DMA-BUF copy", () => {
    expect(dmaBufDescriptionKey("2.53.4")).toBe(
      "settings.general.disable_dmabuf_renderer.description",
    );
    expect(dmaBufDescriptionKey("2.54.0")).toBe(
      "settings.general.disable_dmabuf_renderer.description_new",
    );
    const old = t("en", "settings.general.disable_dmabuf_renderer.description");
    const next = t(
      "en",
      "settings.general.disable_dmabuf_renderer.description_new",
    );
    expect(old).toContain("black or flickers");
    expect(next).toContain("partly painted");
    expect(next).not.toBe(old);
  });

  it("suggests the preset for software rendering or a slow p95", () => {
    expect(suggestCompatibilityPreset(probe(true), null)).toBe(true);
    expect(
      suggestCompatibilityPreset(probe(false), {
        fps: 20,
        p95Ms: 48,
        slowFrames: 5,
        frames: 60,
      }),
    ).toBe(true);
    expect(
      suggestCompatibilityPreset(probe(false), {
        fps: 60,
        p95Ms: 16,
        slowFrames: 0,
        frames: 60,
      }),
    ).toBe(false);
  });

  it("leaves the old DMA-BUF switch out of the 2.54 preset", () => {
    expect(compatibilityPrefs("2.53.4")).toEqual({
      disableDmabufRenderer: true,
      forceVblankTimer: true,
    });
    expect(compatibilityPrefs("2.54.0")).toEqual({
      disableDmabufRenderer: false,
      forceVblankTimer: true,
    });
  });
});
