/** The three boot-time WebKit switches, their restart hint and the preset. */

import { useLocale } from "../../../shared/lib/locale";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import type { PerformancePrefs } from "../data/performance";
import { Row, Segmented, Toggle } from "./controls";
import { dmaBufDescriptionKey } from "./performanceFormat";

export function PerformanceSectionSwitches({
  prefs,
  loaded,
  webkitVersion,
  suggested,
  onUpdatePrefs,
  onApplyCompatibility,
}: {
  prefs: PerformancePrefs;
  loaded: boolean;
  webkitVersion: string | null;
  suggested: boolean;
  onUpdatePrefs: (patch: Partial<PerformancePrefs>) => void;
  onApplyCompatibility: () => void;
}) {
  const { t } = useLocale();

  return (
    <>
      <Row
        id="hardware-acceleration"
        label={t("settings.general.hardware_acceleration.label")}
        description={
          <>
            {t("settings.general.hardware_acceleration.description")}
            <RestartHint />
          </>
        }
      >
        <Segmented
          label={t("settings.general.hardware_acceleration.label")}
          value={prefs.hardwareAcceleration ? "auto" : "off"}
          options={[
            {
              value: "auto",
              label: t("settings.general.hardware_acceleration.option.auto"),
            },
            {
              value: "off",
              label: t("settings.general.hardware_acceleration.option.off"),
            },
          ]}
          onChange={(next) =>
            onUpdatePrefs({ hardwareAcceleration: next === "auto" })
          }
          disabled={!loaded}
        />
      </Row>
      <Row
        id="disable-dmabuf-renderer"
        label={t("settings.general.disable_dmabuf_renderer.label")}
        description={
          <>
            {t(dmaBufDescriptionKey(webkitVersion))}
            <RestartHint />
          </>
        }
      >
        <Toggle
          label={t("settings.general.disable_dmabuf_renderer.label")}
          on={!prefs.disableDmabufRenderer}
          onChange={(next) =>
            onUpdatePrefs({ disableDmabufRenderer: !next })
          }
          disabled={!loaded}
        />
      </Row>
      <Row
        id="force-vblank-timer"
        label={t("settings.general.force_vblank_timer.label")}
        description={
          <>
            {t("settings.general.force_vblank_timer.description")}
            <RestartHint />
          </>
        }
      >
        <Segmented
          label={t("settings.general.force_vblank_timer.label")}
          value={prefs.forceVblankTimer ? "timer" : "auto"}
          options={[
            {
              value: "auto",
              label: t("settings.general.force_vblank_timer.option.auto"),
            },
            {
              value: "timer",
              label: t("settings.general.force_vblank_timer.option.timer"),
            },
          ]}
          onChange={(next) =>
            onUpdatePrefs({ forceVblankTimer: next === "timer" })
          }
          disabled={!loaded}
        />
      </Row>

      {suggested ? (
        <div className="px-4 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
            <p className="min-w-0 flex-1 text-[12px] text-amber-200/90">
              {t("settings.general.performance.compatibility.suggestion")}
            </p>
            <SecondaryButton
              emphasis
              disabled={!loaded}
              onClick={onApplyCompatibility}
            >
              {t("settings.general.performance.compatibility.apply")}
            </SecondaryButton>
          </div>
        </div>
      ) : null}
    </>
  );
}

function RestartHint() {
  const { t } = useLocale();
  return (
    <span className="mt-1 block text-xs text-content/60">
      {t("settings.general.hardware_acceleration.requires_restart")}
    </span>
  );
}
