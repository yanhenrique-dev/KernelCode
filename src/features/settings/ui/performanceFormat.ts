import type { LocaleKey, Translate } from "../../../shared/lib/locale";
import type { PerformancePrefs } from "../data/performance";
import { isWebKit254 } from "../model/gpuDiagnostics";

export const EFFECT_LABEL = {
  auto: "settings.general.visual_effects.option.auto",
  full: "settings.general.visual_effects.option.full",
  reduced: "settings.general.visual_effects.option.reduced",
} as const;

export const CHANGE_LABEL = {
  hardwareAcceleration: "settings.general.hardware_acceleration.label",
  disableDmabufRenderer: "settings.general.disable_dmabuf_renderer.label",
  forceVblankTimer: "settings.general.force_vblank_timer.label",
} as const;

export function changeValue(
  t: Translate,
  key: keyof PerformancePrefs,
  value: boolean,
): string {
  switch (key) {
    case "hardwareAcceleration":
      return t(
        value
          ? "settings.general.hardware_acceleration.option.auto"
          : "settings.general.hardware_acceleration.option.off",
      );
    case "disableDmabufRenderer":
      return t(
        value
          ? "settings.general.disable_dmabuf_renderer.option.off"
          : "settings.general.disable_dmabuf_renderer.option.on",
      );
    case "forceVblankTimer":
      return t(
        value
          ? "settings.general.force_vblank_timer.option.timer"
          : "settings.general.force_vblank_timer.option.auto",
      );
  }
}

export function sessionLabel(sessionType: string | null): string {
  if (!sessionType) return "—";
  if (sessionType.toLowerCase() === "wayland") return "Wayland";
  if (sessionType.toLowerCase() === "x11") return "X11";
  return sessionType;
}

/** The old "disable if black" advice is wrong on WebKitGTK 2.54 and newer. */
export function dmaBufDescriptionKey(version: string | null): LocaleKey {
  return isWebKit254(version)
    ? "settings.general.disable_dmabuf_renderer.description_new"
    : "settings.general.disable_dmabuf_renderer.description";
}

/**
 * From 2.54 the host supplies FORCE_SHM itself; the old DMA-BUF switch causes
 * a partially painted window there, so the preset only adds the vblank timer.
 */
export function compatibilityPrefs(
  version: string | null,
): Pick<PerformancePrefs, "disableDmabufRenderer" | "forceVblankTimer"> {
  return {
    disableDmabufRenderer: !isWebKit254(version),
    forceVblankTimer: true,
  };
}
