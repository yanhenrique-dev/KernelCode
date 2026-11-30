import { useLocale } from "../../../../shared/lib/locale";
import type { NewThreadBackgroundEffect } from "../../model/appearance";
import {
  effectParamSpecs,
  normalizeEffectParams,
} from "../../model/chatBackground/effectParams";
import { Row, Slider } from "../controls";

export function EffectParamsControls({
  effect,
  params,
  onChange,
  onStart,
  onEnd,
}: {
  effect: NewThreadBackgroundEffect;
  params: Record<string, number | string> | undefined;
  onChange: (key: string, value: number) => void;
  onStart?: () => void;
  onEnd?: () => void;
}) {
  const { t } = useLocale();
  const specs = effectParamSpecs(effect);
  if (specs.length === 0) return null;
  const values = normalizeEffectParams(effect, params);
  return (
    <>
      {specs.map((spec) => {
        const value = values[spec.key] ?? spec.default;
        const display =
          spec.step < 1 ? value.toFixed(2) : String(Math.round(value));
        return (
          <Row
            key={spec.key}
            label={t(spec.labelKey)}
            description={t(spec.descriptionKey)}
          >
            <Slider
              label={t(spec.labelKey)}
              value={value}
              display={`${display}${spec.unit ?? ""}`}
              min={spec.min}
              max={spec.max}
              step={spec.step}
              onChange={(next) => onChange(spec.key, next)}
              onStart={onStart}
              onEnd={onEnd}
            />
          </Row>
        );
      })}
    </>
  );
}
