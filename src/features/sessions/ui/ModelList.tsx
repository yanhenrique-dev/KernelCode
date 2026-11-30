import { memo, useMemo, type ReactNode, type RefObject } from "react";
import { Check, ChevronRight, Star } from "../../../shared/ui/icons";
import {
  isEffortSettingId,
  type AgentModel,
} from "../model/models";
import { HARNESS_LABEL, HARNESS_TITLE, type HarnessId } from "../model/session";
import { useLocale, type Translate } from "../../../shared/lib/locale";
import { HarnessIcon } from "./HarnessIcon";
import {
  enTranslate,
  settingLabel,
  settingValue,
} from "./modelSettingLabels";
import {
  FAVORITE_SECTION_ID,
  isPinnedSection,
  type ModelSection,
} from "./modelSections";

const COMPACT_COUNT_TIERS: ReadonlyArray<readonly [number, string]> = [
  [1_000_000_000, "B"],
  [1_000_000, "M"],
  [1_000, "k"],
];

/** 200000 -> "200k", 1600000 -> "1.6M", 1000000000 -> "1B". */
export function formatCompactCount(value: number): string {
  for (let index = 0; index < COMPACT_COUNT_TIERS.length; index += 1) {
    const [divisor, suffix] = COMPACT_COUNT_TIERS[index];
    if (value >= divisor) {
      // A count that rounds up into the next tier (999_999 -> "1000k")
      // promotes instead: "1M".
      const rounded = Number((value / divisor).toFixed(1));
      if (rounded >= 1000 && index > 0) {
        const [upDivisor, upSuffix] = COMPACT_COUNT_TIERS[index - 1];
        return `${Number((value / upDivisor).toFixed(1))}${upSuffix}`;
      }
      return `${rounded}${suffix}`;
    }
  }
  return String(value);
}

function thinkingLevelLabel(
  model: AgentModel,
  values: Record<string, string>,
  tr: Translate = enTranslate,
): string {
  const setting = model.settings?.find(
    (item) => item.id === "thinking" || isEffortSettingId(item.id),
  );
  if (!setting) return "";
  // The session's chosen value wins; every model shares the session-level
  // settings, so other rows show the same label until they get their own.
  const value = settingValue(setting, values);
  const option = setting.options.find((opt) => opt.value === value);
  const level = option ? option.label : value;
  return level ? `${settingLabel(setting, tr)}: ${level}` : "";
}

function SectionChevron({ expanded }: { expanded: boolean }) {
  return (
    <ChevronRight
      aria-hidden="true"
      className={`size-3.5 shrink-0 text-content/40 transition-transform ${
        expanded ? "rotate-90" : ""
      }`}
      strokeWidth={1.75}
    />
  );
}

const ModelRow = memo(function ModelRow({
  item,
  index,
  highlighted,
  currentId,
  favoriteSet,
  showProvenance,
  showHarness,
  available,
  unavailableHint,
  activeRef,
  onPick,
  onToggleFavorite,
  values,
}: {
  item: AgentModel;
  index: number;
  highlighted: boolean;
  currentId: string;
  favoriteSet: ReadonlySet<string>;
  showProvenance: boolean;
  showHarness: boolean;
  available: (harness: HarnessId) => boolean;
  unavailableHint: (harness: HarnessId) => string;
  activeRef: RefObject<HTMLButtonElement | null>;
  onPick: (model: AgentModel) => void;
  onToggleFavorite: (id: string) => void;
  values: Record<string, string>;
}) {
  const { t } = useLocale();
  const selected = item.id === currentId;
  const favorited = favoriteSet.has(item.id);
  const disabled = !available(item.harness);
  const provenance = item.provider?.name ?? HARNESS_TITLE[item.harness];
  const harnessLabel = HARNESS_TITLE[item.harness];
  const context = item.contextWindow
    ? formatCompactCount(item.contextWindow)
    : "";
  const thinking = thinkingLevelLabel(item, values, t);
  const hasMeta = showHarness || showProvenance || !!context || !!thinking;

  return (
    <div
      data-menu-row={disabled ? undefined : index}
      data-menu-highlight={highlighted && !disabled ? "" : undefined}
      className={`group relative z-10 flex items-center rounded-lg px-1 ${
        hasMeta ? "min-h-10" : "h-8"
      } ${disabled ? "text-content/30" : "text-content"}`}
    >
      <button
        ref={highlighted ? activeRef : undefined}
        type="button"
        role="option"
        aria-selected={selected}
        aria-label={t("model.option_aria", {
          name: item.name,
          provider: showHarness
            ? `${harnessLabel} · ${provenance}`
            : provenance,
        })}
        disabled={disabled}
        title={disabled ? unavailableHint(item.harness) : undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onPick(item)}
        className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-1.5 py-1 text-left disabled:cursor-not-allowed"
      >
        {/* The model name owns the full row width. Harness, provider, context
            and effort move to a quieter second line instead of squeezing the
            one thing this picker exists to show. */}
        <span className="min-w-0 truncate text-[13px] leading-4" title={item.name}>
          {item.name}
        </span>
        {hasMeta ? (
          <span className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[10px] leading-3.5 text-content/45">
            {showHarness ? (
              <span
                className="flex shrink-0 items-center gap-1 rounded bg-content/5 px-1 py-0.5 text-[9px] uppercase tracking-wide text-content/45"
                title={harnessLabel}
              >
                <HarnessIcon harness={item.harness} className="size-3" />
                {HARNESS_LABEL[item.harness]}
              </span>
            ) : null}
            {showProvenance ? (
              <span
                className="min-w-0 truncate text-content/40"
                title={provenance}
              >
                {provenance}
              </span>
            ) : null}
            {context ? (
              <span className="shrink-0 tabular-nums text-content/45">
                {context}
              </span>
            ) : null}
            {thinking ? (
              <span
                className="min-w-0 truncate text-content/40"
                title={thinking}
              >
                {thinking}
              </span>
            ) : null}
          </span>
        ) : null}
      </button>
      <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center">
        {selected ? (
          <Check className="size-3.5 text-content/55" strokeWidth={2} />
        ) : null}
      </span>
      <button
        type="button"
        title={favorited ? t("model.fav_remove_title") : t("model.fav_add_title")}
        aria-label={favorited ? t("model.unfavorite_aria", { name: item.name }) : t("model.favorite_aria", { name: item.name })}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          onToggleFavorite(item.id);
        }}
        className={`grid size-6 shrink-0 place-items-center rounded-md ${
          favorited ? "text-content/60" : "text-content/35"
        }`}
      >
        <Star
          aria-hidden="true"
          className="size-3.5"
          strokeWidth={1.75}
          fill={favorited ? "currentColor" : "none"}
        />
      </button>
    </div>
  );
});

type ModelSectionListProps = {
  sections: ModelSection[];
  currentId: string;
  activeIndex: number;
  favorites: string[];
  values: Record<string, string>;
  isExpanded: (id: string) => boolean;
  onToggleSection: (id: string) => void;
  onPick: (model: AgentModel) => void;
  onToggleFavorite: (id: string) => void;
  activeRef: RefObject<HTMLButtonElement | null>;
  emptyLabel: ReactNode;
  available: (harness: HarnessId) => boolean;
  unavailableHint: (harness: HarnessId) => string;
};

export function ModelSectionList({
  sections,
  currentId,
  activeIndex,
  favorites,
  values,
  isExpanded,
  onToggleSection,
  onPick,
  onToggleFavorite,
  activeRef,
  emptyLabel,
  available,
  unavailableHint,
}: ModelSectionListProps) {
  const { t } = useLocale();
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const showHarness = useMemo(
    () =>
      new Set(
        sections.flatMap((section) => section.models.map((item) => item.harness)),
      ).size > 1,
    [sections],
  );
  if (sections.length === 0) {
    return (
      <div className="px-2 py-3 text-[12px] text-content/50">{emptyLabel}</div>
    );
  }
  let cursor = 0;
  return (
    <>
      {sections.map((section) => {
        const expanded = isExpanded(section.id);
        const label = isPinnedSection(section.id)
          ? section.id === FAVORITE_SECTION_ID
            ? t("model.section.favorites")
            : t("model.section.recent")
          : section.label;
        return (
          <div key={section.id} role="group" aria-label={label}>
            <button
              type="button"
              aria-expanded={expanded}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onToggleSection(section.id)}
              className="flex w-full items-center gap-1.5 rounded-md px-2.5 pb-1 pt-2 text-left text-[10px] font-medium uppercase tracking-wide text-content/40 outline-none hover:text-content/60 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="shrink-0 text-[10px] tabular-nums text-content/30">
                {section.models.length}
              </span>
              <SectionChevron expanded={expanded} />
            </button>
            {expanded
              ? section.models.map((item) => {
                  const index = cursor++;
                  return (
                    <ModelRow
                      key={`${section.id}:${item.id}`}
                      item={item}
                      index={index}
                      highlighted={index === activeIndex}
                      currentId={currentId}
                      favoriteSet={favoriteSet}
                      showProvenance={isPinnedSection(section.id)}
                      showHarness={showHarness}
                      available={available}
                      unavailableHint={unavailableHint}
                      activeRef={activeRef}
                      onPick={onPick}
                      onToggleFavorite={onToggleFavorite}
                      values={values}
                    />
                  );
                })
              : null}
          </div>
        );
      })}
    </>
  );
}
