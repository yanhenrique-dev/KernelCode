import {
  AiIdea,
  CircleDashed,
  PanelRight,
  Pencil,
  Play,
} from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { planSummary, planTitle } from "../model/plan";
import type { HarnessId, PlanBlockMeta, PlanBuildTarget } from "../model/session";
import { BuildTargetButton } from "./SecondOpinionButton";

type Props = {
  text: string;
  streaming?: boolean;
  busy?: boolean;
  plan?: PlanBlockMeta;
  harness?: HarnessId;
  model?: string;
  modelSettings?: Record<string, string>;
  /** A newer plan replaced this card: it stays as history, without Build. */
  superseded?: boolean;
  onOpen?: () => void;
  onAdjust?: () => void;
  onBuild?: (target?: PlanBuildTarget) => void;
};

export function PlanPreview({
  text,
  streaming,
  busy,
  plan,
  harness,
  model,
  modelSettings,
  superseded,
  onOpen,
  onAdjust,
  onBuild,
}: Props) {
  const { t } = useLocale();
  const title = planTitle(text);
  const summary = planSummary(text);
  const buildDisabled =
    busy ||
    superseded ||
    streaming ||
    !text.trim() ||
    plan?.status === "streaming" ||
    plan?.status === "building" ||
    plan?.status === "built";
  const buildLabel =
    plan?.status === "building"
      ? t("surface.plan.building")
      : plan?.status === "built"
        ? t("surface.plan.built")
        : t("surface.plan.build");

  return (
    <div
      className={`mb-2 overflow-hidden rounded-[12px] border border-content/10 bg-content/7 ${
        superseded ? "opacity-60" : ""
      }`}
    >
      <div className="flex items-start gap-2.5 px-3 py-2.5">
        {streaming ? (
          <CircleDashed aria-hidden
            className="mt-0.5 size-4 shrink-0 text-content/40"
            strokeWidth={1.75}
          />
        ) : (
          <AiIdea aria-hidden
            className="mt-0.5 size-4 shrink-0 text-content/40"
            strokeWidth={1.75}
          />
        )}
        <div className="min-w-0 flex-1">
          {onOpen ? (
            <button
              type="button"
              className="block w-full truncate text-left font-sans text-[13px] font-medium text-content/90 hover:text-yellow-100"
              title={title}
              onClick={onOpen}
            >
              {title}
            </button>
          ) : (
            <span
              className="block truncate font-sans text-[13px] font-medium text-content/90"
              title={title}
            >
              {title}
            </span>
          )}
          {summary ? (
            <p className="mt-0.5 line-clamp-3 font-sans text-[12px] leading-4.5 text-content/50">
              {summary}
            </p>
          ) : null}
          {superseded ? (
            <p className="mt-1 font-sans text-[11px] leading-4 text-content/35">
              {t("surface.plan.superseded")}
            </p>
          ) : null}
          {onOpen || onAdjust || onBuild ? (
            <div className="mt-2 flex items-center justify-end gap-1.5">
              {onOpen ? (
                <button
                  type="button"
                  title={t("surface.plan.open_pane")}
                  aria-label={t("surface.plan.open_pane_aria")}
                  className="flex h-6 shrink-0 items-center gap-1 rounded-md bg-content/8 px-2 font-sans text-[11px] text-content/70 hover:bg-content/12 hover:text-content"
                  onClick={onOpen}
                >
                  <PanelRight aria-hidden className="size-3" strokeWidth={1.75} />
                  {t("surface.plan.open")}
                </button>
              ) : null}
              {onAdjust && !superseded ? (
                <button
                  type="button"
                  title={t("surface.plan.adjust_hint")}
                  disabled={buildDisabled}
                  className="flex h-6 shrink-0 items-center gap-1 rounded-md bg-content/8 px-2 font-sans text-[11px] text-content/70 hover:bg-content/12 hover:text-content disabled:cursor-not-allowed disabled:opacity-40"
                  onClick={onAdjust}
                >
                  <Pencil aria-hidden className="size-3" strokeWidth={1.75} />
                  {t("surface.plan.adjust")}
                </button>
              ) : null}
              {onBuild ? (
                <div className="flex items-center font-sans">
                  <button
                    type="button"
                    title={t("surface.plan.build_this")}
                    disabled={buildDisabled}
                    className={`flex h-6 shrink-0 items-center gap-1 bg-content px-2 font-sans text-[11px] text-background-base hover:bg-content/90 disabled:cursor-not-allowed disabled:opacity-40 ${
                      harness ? "rounded-l-md" : "rounded-md"
                    }`}
                    onClick={() => onBuild()}
                  >
                    <Play aria-hidden className="size-3" strokeWidth={1.75} />
                    {buildLabel}
                  </button>
                  {harness ? (
                    <BuildTargetButton
                      from={harness}
                      model={model}
                      settings={modelSettings}
                      disabled={buildDisabled}
                      onPick={onBuild}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
