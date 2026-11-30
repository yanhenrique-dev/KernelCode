import { useRef, useState, type RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  COMPACT_THRESHOLD_RATIO,
  contextBreakdown,
  contextCompactThreshold,
  contextPercentLabel,
  contextRatio,
  contextRemaining,
  contextTooltip,
  formatExactTokens,
  formatTokens,
  type ContextUsage,
} from "../model/contextUsage";
import { Popover } from "../../../shared/ui/Popover";
import "./ContextMeter.css";

const SIZE = 14;
const STROKE = 2;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Ring turns amber then red as the window fills. */
function ringClass(ratio: number): string {
  if (ratio >= 0.9) return "text-red-400";
  if (ratio >= 0.75) return "text-amber-400";
  return "text-content/45";
}

/**
 * Circular gauge for how full the model context window is.
 *
 * Renders nothing until the harness reports both halves — Cursor's ACP stream
 * carries no usage at all, and a ring guessing at a number is worse than no
 * ring. A conversation with nothing in it yet is the exception: its context
 * is known to be empty, so `empty` shows a bare ring.
 */
export function ContextMeter({
  usage,
  onCompact,
  compactDisabled = false,
  empty = false,
  compacting = false,
  placementAnchor,
}: {
  usage?: ContextUsage;
  onCompact?: () => void;
  compactDisabled?: boolean;
  /** The conversation has no messages yet. */
  empty?: boolean;
  /** The provider is rewriting the context window. */
  compacting?: boolean;
  /** Positions the panel against a larger container, not the ring. */
  placementAnchor?: RefObject<HTMLElement | null>;
}) {
  const { locale, t } = useLocale();
  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const ratio = contextRatio(usage);
  if (!compacting && (!usage || ratio === null)) {
    return empty ? (
      <span title={t("context.empty")} className="grid shrink-0">
        <MeterRing ratio={0} label={t("context.empty")} />
      </span>
    ) : null;
  }

  const shownRatio = ratio ?? 0;
  const estimated = usage?.estimated === true;
  const percent = contextPercentLabel(usage, locale);
  const { headline: measuredHeadline } = usage
    ? contextTooltip(usage, t, locale)
    : { headline: t("context.used_none") };
  const headline =
    estimated && percent !== null
      ? t("context.used_percent_estimated", { percent })
      : measuredHeadline;
  const breakdown = contextBreakdown(usage);
  const window = usage?.window;
  const detail = window
    ? t("context.popover_detail", {
        used: formatTokens(usage?.used ?? 0, locale),
        window: formatTokens(window, locale),
      })
    : t("context.detail_tokens", {
        used: formatTokens(usage?.used ?? 0, locale),
      });
  const popoverDetail = window
    ? t("context.popover_detail", {
        used: formatExactTokens(usage?.used ?? 0, locale),
        window: formatExactTokens(window, locale),
      })
    : formatTokens(usage?.used ?? 0, locale);
  const threshold = contextCompactThreshold(usage);
  const cachePercent =
    breakdown && breakdown.prompt > 0 && breakdown.cached > 0
      ? new Intl.NumberFormat(locale, {
          maximumFractionDigits: 1,
        }).format((breakdown.cached / breakdown.prompt) * 100)
      : null;
  // `cached` already includes cache writes (read + write); subtracting
  // `cacheWrite` again would double-count and understate fresh input.
  const fresh = breakdown
    ? Math.max(0, breakdown.prompt - breakdown.cached)
    : 0;
  const barPercent = (tokens: number) =>
    window ? Math.min(100, Math.max(0, (tokens / window) * 100)) : 0;
  const cachedPercent = breakdown ? barPercent(breakdown.cached) : 0;
  const freshPercent = barPercent(fresh);
  const generatedPercent = breakdown ? barPercent(breakdown.generated) : 0;
  const totalPercent = cachedPercent + freshPercent + generatedPercent;
  const barScale = totalPercent > 100 ? 100 / totalPercent : 1;
  const segmentWidth = (value: number) =>
    value > 0 ? `max(2px, ${value * barScale}%)` : 0;
  const actionsOpen = open && onCompact != null;
  const compactLabel = t("context.compacting");
  const label = compacting
    ? compactLabel
    : t(
        estimated ? "context.actions_aria_estimated" : "context.actions_aria",
        { headline, detail },
      );
  const accessibleLabel = compacting
    ? compactLabel
    : `${headline}, ${detail}`;
  const chipContent = (
    <MeterRing
      ratio={shownRatio}
      label={onCompact ? undefined : accessibleLabel}
      spinning={compacting}
    />
  );

  const trigger = onCompact ? (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={actionsOpen}
      onClick={() => setOpen((value) => !value)}
      className="-m-1 grid rounded-sm p-1 outline-none focus-visible:ring-1 focus-visible:ring-accent"
    >
      {chipContent}
    </button>
  ) : (
    <span title={accessibleLabel} className="grid shrink-0">
      {chipContent}
    </span>
  );

  return (
    <div
      ref={root}
      className="relative shrink-0"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {trigger}
      <Popover
        open={hovered || actionsOpen}
        anchor={root}
        placementAnchor={placementAnchor}
        side="top"
        align="end"
        gap={10}
        role="dialog"
        aria-label={compacting ? compactLabel : headline}
        onDismiss={onCompact ? () => setOpen(false) : undefined}
        className={`w-[330px] overflow-y-auto p-4 tabular-nums ${actionsOpen ? "" : "pointer-events-none"}`}
      >
        {compacting ? (
          <CompactingState
            label={compactLabel}
            detail={t("context.compacting_detail")}
          />
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="font-mono text-[19px] leading-none tabular-nums text-content">
                  {percent ?? formatTokens(usage?.used ?? 0, locale)}
                  {percent !== null ? (
                    <span className="text-[11px] text-content/45">%</span>
                  ) : null}
                </span>
                <div className="mt-1 text-[11px] leading-4 text-content/50">
                  {popoverDetail}
                </div>
              </div>
              {window && threshold !== undefined ? (
                <div className="shrink-0 text-right text-[11px] leading-4 text-amber-300/90">
                  {t("context.compact_at", {
                    tokens: formatTokens(threshold, locale),
                  })}
                  <br />
                  {t("context.compact_buffer")}
                </div>
              ) : null}
            </div>
            {breakdown && window ? (
              <>
                <div className="relative mt-4">
                  <div
                    role="progressbar"
                    aria-valuenow={Math.round(shownRatio * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={t("context.usage")}
                    className="flex h-2 gap-0.5 overflow-hidden rounded bg-content/8"
                  >
                    <span
                      className="context-bar-segment block h-full bg-emerald-400/80"
                      style={{ width: segmentWidth(cachedPercent) }}
                    />
                    <span
                      className="context-bar-segment block h-full bg-accent"
                      style={{ width: segmentWidth(freshPercent) }}
                    />
                    <span
                      className="context-bar-segment block h-full bg-purple-400/80"
                      style={{ width: segmentWidth(generatedPercent) }}
                    />
                  </div>
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 top-0 h-2"
                  >
                    <span
                      className="context-threshold-caption absolute bottom-full pb-0.5 text-[9px] leading-none text-amber-300/80"
                      style={{ left: `${COMPACT_THRESHOLD_RATIO * 100}%` }}
                    >
                      {t("context.threshold")}
                    </span>
                    <span
                      className="context-threshold-line absolute top-0 h-full bg-amber-400/70"
                      style={{ left: `${COMPACT_THRESHOLD_RATIO * 100}%` }}
                    />
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] leading-4 text-content/55">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="size-[7px] shrink-0 bg-emerald-400/80"
                    />
                    {t("context.cached")}{" "}
                    <span className="font-mono text-content/80">
                      {formatTokens(breakdown.cached, locale)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="size-[7px] shrink-0 bg-accent" />
                    {t("context.legend_fresh")}{" "}
                    <span className="font-mono text-content/80">
                      {formatTokens(fresh, locale)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="size-[7px] shrink-0 bg-purple-400/80"
                    />
                    {t("context.generated")}{" "}
                    <span className="font-mono text-content/80">
                      {formatTokens(breakdown.generated, locale)}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="size-[7px] shrink-0 bg-content/20"
                    />
                    {t("context.legend_free")}{" "}
                    <span className="font-mono text-content/80">
                      {formatTokens(contextRemaining(usage) ?? 0, locale)}
                    </span>
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-content/10 bg-content/8">
                  <DetailCell
                    label={t("context.prompt")}
                    tone="bg-accent"
                    value={formatTokens(breakdown.prompt, locale)}
                    valueClass="text-accent"
                    sub={percent !== null ? `${percent}%` : undefined}
                  />
                  <DetailCell
                    label={t("context.cached")}
                    tone="bg-emerald-400/80"
                    value={formatTokens(breakdown.cached, locale)}
                    valueClass="text-emerald-300/90"
                    sub={cachePercent !== null ? `${cachePercent}%` : undefined}
                  />
                  <DetailCell
                    label={t("context.cache_write")}
                    tone="bg-emerald-400/40"
                    value={formatTokens(breakdown.cacheWrite, locale)}
                  />
                  <DetailCell
                    label={t("context.generated")}
                    tone="bg-purple-400/80"
                    value={formatTokens(breakdown.generated, locale)}
                    valueClass="text-purple-300/90"
                  />
                  <DetailCell
                    label={t("context.reasoning")}
                    tone="bg-pink-400"
                    value={formatTokens(breakdown.reasoning, locale)}
                  />
                  <DetailCell
                    label={t("context.remaining")}
                    tone="bg-content/20"
                    value={formatTokens(contextRemaining(usage) ?? 0, locale)}
                    valueClass="text-amber-300/90"
                  />
                </div>
              </>
            ) : null}
          </>
        )}
        {onCompact ? (
          <button
            type="button"
            disabled={compactDisabled || compacting}
            title={
              compactDisabled || compacting
                ? t("context.compact_busy")
                : t("context.compact_title")
            }
            onClick={() => {
              setOpen(false);
              onCompact?.();
            }}
            className="mt-3 w-full rounded-md border border-content/10 bg-content/[0.04] px-2 py-2 text-[11px] font-medium text-content/75 outline-none transition-colors hover:border-accent/30 hover:bg-accent/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t("context.compact_now")}
          </button>
        ) : null}
      </Popover>
    </div>
  );
}

function CompactingState({ label, detail }: { label: string; detail: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="relative grid size-4 shrink-0 place-items-center">
        <span className="absolute inset-0 rounded-full border border-accent/30" />
        <span className="size-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
      </span>
      <div className="min-w-0">
        <div className="text-[12px] leading-4 text-content">{label}</div>
        <div className="text-[11px] leading-4 text-content/50">{detail}</div>
      </div>
    </div>
  );
}

function DetailCell({
  label,
  tone,
  value,
  valueClass,
  sub,
}: {
  label: string;
  tone: string;
  value: string;
  valueClass?: string;
  sub?: string;
}) {
  return (
    <div className="min-w-0 bg-content/[0.03] px-2 py-1.5">
      <div className="flex items-center gap-1.5 text-[10px] leading-4 text-content/55">
        <span aria-hidden className={`size-[7px] shrink-0 ${tone}`} />
        <span className="truncate">{label}</span>
      </div>
      <div
        className={`mt-0.5 font-mono text-[12px] leading-4 tabular-nums ${valueClass ?? "text-content/80"}`}
      >
        {value}
        {sub ? <span className="ml-1 text-[10px] text-content/45">{sub}</span> : null}
      </div>
    </div>
  );
}

function MeterRing({
  ratio,
  label,
  spinning = false,
}: {
  ratio: number;
  label?: string;
  spinning?: boolean;
}) {
  return (
    <svg
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className={ringClass(ratio)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        className="opacity-25"
      />
      {/* A round cap would leave a dot on an empty ring. */}
      {ratio > 0 ? (
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - ratio)}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          opacity={spinning ? 0.3 : 1}
          className="context-ring-value"
        />
      ) : null}
      {spinning ? (
        <circle
          className="context-ring-spin text-accent"
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth={STROKE}
          strokeLinecap="round"
          strokeDasharray="7 37"
        />
      ) : null}
    </svg>
  );
}
