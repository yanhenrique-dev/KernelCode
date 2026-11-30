import {
  ChartBreakoutSquare,
  Check,
  ListBullet,
} from "../../../shared/ui/icons";
import { useRef, useState } from "react";
import {
  CopyTurnButton,
  SaveImageButton,
  SaveNoteButton,
} from "./TranscriptActions";
import { HandoffButton, SecondOpinionButton } from "./SecondOpinionButton";
import { HarnessIcon } from "./HarnessIcon";
import { formatElapsed } from "../../../shared/lib/duration";
import { Popover } from "../../../shared/ui/Popover";
import {
  getIntlLocale,
  t as translate,
  useLocale,
  type Locale,
  type Translate,
} from "../../../shared/lib/locale";
import type { HarnessId, ModelTarget, TurnMetrics } from "../model/session";

const enTranslate: Translate = (key, vars) => translate("en", key, vars);

/**
 * What a finished turn leaves under the answer: what you can do with it, and
 * when it landed. The clock lives on the fold line above, from the first token
 * to the last, so it is not repeated here.
 */
export function TurnDuration({
  turnId,
  elapsedMs,
  label: completionLabel,
  metrics,
  interrupted = false,
  labelHidden = false,
  modelName,
  harness,
  completedAt,
  copyText: output,
  onSaveNote,
  onShowWork,
  workExpanded,
  fromHarness,
  fromModel,
  onSecondOpinion,
  onHandoff,
  revealOnHover = false,
}: {
  turnId: string;
  elapsedMs: number | null;
  label?: string;
  metrics?: TurnMetrics;
  /** The turn was cut short: say so beside the duration, not in its own row. */
  interrupted?: boolean;
  /** True when the fold line above already keeps the time for this turn. */
  labelHidden?: boolean;
  modelName?: string;
  harness?: HarnessId;
  completedAt?: number;
  copyText?: string;
  onSaveNote?: (text: string) => void | Promise<void>;
  onShowWork?: () => void;
  workExpanded?: boolean;
  fromHarness?: HarnessId;
  /** The turn's own model, so a same-harness second opinion can hide it. */
  fromModel?: string;
  onSecondOpinion?: (target: ModelTarget) => void;
  onHandoff?: (target: ModelTarget) => void;
  /** Sit in the gap under the turn and show on hover, as a sent message's do. */
  revealOnHover?: boolean;
}) {
  const { t } = useLocale();
  const label =
    (completionLabel ?? formatWorkingDuration(elapsedMs, modelName, true, t)) +
    (interrupted ? ` ${t("session.interrupt.suffix")}` : "");
  const dot = (
    <span
      aria-hidden
      className="size-[3px] shrink-0 rounded-full bg-content/25"
    />
  );
  return (
    <div
      data-turn-actions
      aria-label={label}
      className={`flex w-full min-w-0 max-w-full items-center gap-2.5 overflow-hidden px-4 pt-1 pb-3 font-sans text-sm text-content/40${revealOnHover ? " turn-actions-hover" : ""}`}
    >
      <span className="flex shrink-0 items-center gap-1">
        {output ? (
          <>
            <CopyTurnButton text={output} />
            {turnId ? <SaveImageButton turnId={turnId} /> : null}
            {onSaveNote ? (
              <SaveNoteButton text={output} onSave={onSaveNote} />
            ) : null}
          </>
        ) : (
          <Check className="size-3.5" strokeWidth={1.75} />
        )}
        {onShowWork ? (
          <button
            type="button"
            title={
              workExpanded
                ? t("transcript.hide_activity")
                : t("transcript.show_activity")
            }
            aria-label={
              workExpanded
                ? t("transcript.hide_activity")
                : t("transcript.show_activity")
            }
            aria-expanded={!!workExpanded}
            onClick={onShowWork}
            className={`rounded-md p-1 outline-none hover:bg-content/8 hover:text-content/70 focus-visible:ring-1 focus-visible:ring-accent ${workExpanded ? "bg-content/8 text-content/70" : "text-content/40"}`}
          >
            <ListBullet aria-hidden className="size-3.5" strokeWidth={1.75} />
          </button>
        ) : null}
        {fromHarness && onHandoff ? (
          <HandoffButton from={fromHarness} onPick={onHandoff} />
        ) : null}
        {fromHarness && onSecondOpinion ? (
          <SecondOpinionButton
            from={fromHarness}
            fromModel={fromModel}
            onPick={onSecondOpinion}
            includeCurrent
            excludeFromModel
          />
        ) : null}
        <TurnMetricsBadge metrics={metrics} elapsedMs={elapsedMs} />
      </span>
      {labelHidden ? null : (
        <span className="flex min-w-0 items-center gap-2.5">
          {dot}
          <span className="flex min-w-0 items-center gap-1.5">
            {harness ? (
              <HarnessIcon harness={harness} className="size-3.5 shrink-0" />
            ) : null}
            <span className="min-w-0 truncate" title={label}>
              {label}
            </span>
          </span>
        </span>
      )}
      {completedAt != null ? (
        <span className="flex shrink-0 items-center gap-2.5">
          {dot}
          <span className="shrink-0 text-content/35">
            {formatClockTime(completedAt)}
          </span>
        </span>
      ) : null}
    </div>
  );
}

function TurnMetricsBadge({
  metrics,
  elapsedMs,
}: {
  metrics?: TurnMetrics;
  elapsedMs: number | null;
}) {
  const { locale, t } = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  if (!metrics || !hasTurnMetrics(metrics)) return null;

  const outputRate =
    metrics.outputTokens != null && elapsedMs != null && elapsedMs > 0
      ? metrics.outputTokens / (elapsedMs / 1000)
      : undefined;
  const headline =
    [
      metrics.cacheHitPercent != null
        ? t("transcript.metrics.cache_hit", {
            percent: Math.round(metrics.cacheHitPercent),
          })
        : null,
      outputRate != null
        ? t("transcript.metrics.output_rate", {
            rate: formatMetricCount(outputRate, locale),
          })
        : null,
    ]
      .filter(Boolean)
      .join(" · ") || t("transcript.turn_tokens");
  const detail = [
    metrics.inputTokens != null
      ? t("transcript.metrics.input", {
          count: formatMetricCount(metrics.inputTokens, locale),
        })
      : null,
    metrics.outputTokens != null
      ? t("transcript.metrics.output", {
          count: formatMetricCount(metrics.outputTokens, locale),
        })
      : null,
    metrics.cacheReadTokens != null
      ? t("transcript.metrics.cached", {
          count: formatMetricCount(metrics.cacheReadTokens, locale),
        })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const label = [headline, detail].filter(Boolean).join(". ");

  return (
    <div
      ref={root}
      className="relative shrink-0 ml-[3px]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
    >
      <span
        role="img"
        tabIndex={0}
        aria-label={`${t("transcript.turn_metrics")}: ${label}`}
        title={t("transcript.turn_metrics")}
        className="grid rounded-md p-1 text-content/40 outline-none hover:bg-content/8 hover:text-content/70 focus-visible:ring-1 focus-visible:ring-accent"
      >
        <ChartBreakoutSquare aria-hidden className="size-3.5" strokeWidth={1.75} />
      </span>
      <Popover
        open={hovered}
        anchor={root}
        side="top"
        align="start"
        className="pointer-events-none w-max px-2.5 py-1.5"
      >
        <div className="text-[12px] leading-4 text-content">{headline}</div>
        {detail ? (
          <div className="text-[11px] leading-4 text-content/50">
            {detail}
          </div>
        ) : null}
      </Popover>
    </div>
  );
}

function hasTurnMetrics(metrics: TurnMetrics): boolean {
  return (
    metrics.cacheHitPercent != null ||
    (metrics.inputTokens ?? 0) > 0 ||
    (metrics.outputTokens ?? 0) > 0 ||
    (metrics.cacheReadTokens ?? 0) > 0 ||
    (metrics.cacheWriteTokens ?? 0) > 0
  );
}

// Formatters are shared across every turn footer. Constructing one per row on
// each streaming render is measurable with a long history; locale stays the
// cache key so a locale switch still formats with the right conventions.
const compactFormatters = new Map<string, Intl.NumberFormat>();
const clockFormatters = new Map<string, Intl.DateTimeFormat>();

function compactFormatter(locale: Locale, precise: boolean): Intl.NumberFormat {
  const resolved = getIntlLocale(locale);
  const key = `${resolved}:${precise ? 1 : 0}`;
  let formatter = compactFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(resolved, {
      notation: "compact",
      maximumFractionDigits: precise ? 1 : 0,
    });
    compactFormatters.set(key, formatter);
  }
  return formatter;
}

function formatMetricCount(value: number, locale: Locale): string {
  const rounded = Math.max(0, Math.round(value));
  return compactFormatter(locale, value >= 1000).format(rounded);
}

/** Wall-clock stamp for a finished turn, in the reader's own locale. */
export function formatClockTime(epochMs: number): string {
  const resolved = getIntlLocale();
  let formatter = clockFormatters.get(resolved);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(resolved, {
      hour: "numeric",
      minute: "2-digit",
    });
    clockFormatters.set(resolved, formatter);
  }
  return formatter.format(epochMs);
}

export function formatWorkingDuration(
  elapsedMs: number | null,
  modelName?: string,
  done = false,
  tr: Translate = enTranslate,
): string {
  const who = modelName?.trim();
  const elapsed = elapsedMs == null ? null : formatElapsed(elapsedMs);
  const verb = done
    ? tr(who ? "transcript.worked" : "transcript.worked_cap")
    : tr(who ? "transcript.working" : "transcript.working_cap");
  if (elapsed == null) {
    if (done) return who ? `${who} ${verb}` : verb;
    return who ? `${who} ${verb}…` : `${verb}…`;
  }
  const forLabel = tr("transcript.duration_for");
  return who
    ? `${who} ${verb} ${forLabel} ${elapsed}`
    : `${verb} ${forLabel} ${elapsed}`;
}
