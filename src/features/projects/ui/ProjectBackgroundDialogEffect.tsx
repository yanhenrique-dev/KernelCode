import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import {
  NEW_THREAD_BACKGROUND_EFFECTS,
  newThreadBackgroundEffectDescription,
  newThreadBackgroundEffectLabel,
  type NewThreadBackgroundEffect,
} from "../../settings/model/appearance";
import { ProjectBackgroundRow } from "./ProjectBackgroundDialogRow";

type ParamSpec = {
  key: string;
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
  labelKey: LocaleKey;
  descriptionKey: LocaleKey;
};

type Props = {
  effect: NewThreadBackgroundEffect;
  effectOptions: readonly NewThreadBackgroundEffect[];
  params: Record<string, number>;
  paramSpecs: readonly ParamSpec[];
  onEffectChange: (effect: NewThreadBackgroundEffect) => void;
  onParamChange: (key: string, value: number) => void;
};

function isNewThreadEffect(value: string): value is NewThreadBackgroundEffect {
  return NEW_THREAD_BACKGROUND_EFFECTS.some((option) => option === value);
}

/** Effect picker and the sliders for the selected effect's parameters. */
export function ProjectBackgroundDialogEffect({
  effect,
  effectOptions,
  params,
  paramSpecs,
  onEffectChange,
  onParamChange,
}: Props) {
  const { t } = useLocale();

  return (
    <>
      <div className="border-t border-stroke pt-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <span className="text-[13px] font-medium text-content">
              {t("project.bg.effect.label")}
            </span>
            <p className="text-[11px] text-content/45 line-clamp-1">
              {newThreadBackgroundEffectDescription(effect, t)}
            </p>
          </div>
          <div className="w-36 shrink-0">
            <SearchableSelect
              label={t("project.bg.effect_label")}
              variant="transparent"
              value={effect}
              options={effectOptions.map((option) => ({
                value: option,
                label: newThreadBackgroundEffectLabel(option, t),
              }))}
              onChange={(next) => {
                if (isNewThreadEffect(next)) onEffectChange(next);
              }}
              searchable={false}
              align="end"
            />
          </div>
        </div>
      </div>

      {paramSpecs.map((spec) => {
        const value = params[spec.key] ?? spec.default;
        const display =
          spec.step < 1 ? value.toFixed(2) : String(Math.round(value));
        return (
          <ProjectBackgroundRow key={spec.key} label={t(spec.labelKey)}>
            <div className="flex w-56 items-center gap-3">
              <input
                type="range"
                min={spec.min}
                max={spec.max}
                step={spec.step}
                value={value}
                aria-label={t(spec.labelKey)}
                title={t(spec.descriptionKey)}
                className="sidebar-opacity-slider min-w-0 flex-1"
                onChange={(event) =>
                  onParamChange(spec.key, Number(event.target.value))
                }
              />
              <span className="w-10 shrink-0 text-right text-[12px] tabular-nums text-content">
                {display}
                {spec.unit ?? ""}
              </span>
            </div>
          </ProjectBackgroundRow>
        );
      })}
    </>
  );
}
