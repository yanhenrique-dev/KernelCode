import { useRef, useState } from "react";
import {
  getIntlLocale,
  useLocale,
  type Translate,
} from "../../../shared/lib/locale";
import {
  clampUsedPercent,
  DAILY_WINDOW_MINUTES,
  formatResetCountdown,
  formatWindowLabel,
  rateLimitWindowTooltip,
  usagePercentPair,
  type ProviderRateLimits,
  type RateLimitWindow,
} from "../../providers/model/rateLimits";
import { HARNESS_TITLE, type HarnessId } from "../model/session";
import { HarnessIcon } from "./HarnessIcon";
import { RefreshCw } from "../../../shared/ui/icons";
import { Popover, type PopoverDismissReason } from "../../../shared/ui/Popover";
import { PrivateEmail } from "../../settings/ui/PrivateEmail";
import { useOpenCodeAccount } from "../../providers/model/account";
import { useTopChromeInset } from "../../../shared/lib/topChromeInset";

type UsageWindowEntry = {
  key: "session" | "weekly" | "monthly";
  window: RateLimitWindow;
};

/** `inset` is the footer on the inset layout's outer glass: pill-shaped chips. */
export type UsageChipVariant = "footer" | "inset" | "composer";

export const USAGE_CHIP_CLASSES: Record<UsageChipVariant, string> = {
  footer:
    "-mx-1 inline-flex h-5 min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-1 text-content/55 transition-[background-color,color] duration-150 ease-out hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-accent",
  inset:
    "inline-flex h-5 min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-content/55 transition-[background-color,color] duration-150 ease-out hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-accent",
  composer:
    "inline-flex h-6.5 min-w-0 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-content/55 transition-colors hover:bg-content/8 hover:text-content focus-visible:outline-2 focus-visible:outline-accent",
};

export function UsageProviderChip({
  limits,
  now,
  presentation,
  variant = "footer",
  onOpen,
}: {
  limits: ProviderRateLimits;
  now: number;
  presentation?: { harness: HarnessId; label: string; sourceLabel?: string };
  /** `composer` matches the quiet tool buttons under a Mono's composer. */
  variant?: UsageChipVariant;
  /** Called before opening, so the caller can refresh a stale snapshot. */
  onOpen?: () => void;
}) {
  const { t } = useLocale();
  const topInset = useTopChromeInset();
  const account = useOpenCodeAccount();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const loading =
    limits.status === "idle" ||
    (limits.status === "fetching" &&
      !limits.session &&
      !limits.weekly &&
      !limits.monthly);
  const disconnected = limits.status === "unavailable";
  const windows = usageWindows(limits);
  const tightest = windows.reduce<RateLimitWindow | null>((best, entry) => {
    if (!best || entry.window.usedPercent > best.usedPercent) {
      return entry.window;
    }
    return best;
  }, null);
  const tooltip = windows
    .map((entry) => rateLimitWindowTooltip(entry.window, now))
    .join(" · ");
  const providerLabel = presentation?.label ?? HARNESS_TITLE[limits.provider];
  const iconHarness = presentation?.harness ?? limits.provider;

  const dismiss = (reason: PopoverDismissReason) => {
    setOpen(false);
    if (reason === "escape") {
      requestAnimationFrame(() => trigger.current?.focus());
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={USAGE_CHIP_CLASSES[variant]}
        aria-label={t("picker.usage.chip_aria", { name: providerLabel })}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={
          tooltip ||
          limits.error ||
          (disconnected
            ? t("picker.usage.empty_disconnected")
            : loading
              ? t("picker.usage.loading_state")
              : t("picker.usage.details"))
        }
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((value) => !value);
        }}
      >
        <HarnessIcon harness={iconHarness} className="size-3 shrink-0" />
        {loading ? (
          <span className="animate-pulse text-content/35">···</span>
        ) : disconnected ? (
          <span className="text-content/35">
            {providerLabel}: {t("usage.chip.not_connected")}
          </span>
        ) : windows.length === 0 ? (
          <span className="text-content/35">{emptyUsageLabel(limits, t)}</span>
        ) : (
          <>
            {tightest ? <MiniBar usedPct={tightest.usedPercent} /> : null}
            <span className="flex min-w-0 items-center gap-1.5 tabular-nums">
              {windows.map((entry, index) => {
                const { used } = usagePercentPair(entry.window.usedPercent);
                return (
                  <span
                    key={entry.key}
                    className="inline-flex items-baseline gap-1"
                  >
                    {index > 0 ? (
                      <span className="text-content/20">·</span>
                    ) : null}
                    <span className="text-[10px] leading-4 text-content/40">
                      {chipWindowLabel(entry, t)}
                    </span>
                    <span className="text-[11px] font-medium leading-4 text-content/75">
                      {used}%
                    </span>
                  </span>
                );
              })}
            </span>
          </>
        )}
      </button>
      <Popover
        open={open}
        anchor={trigger}
        side="top"
        align="start"
        // The chip sits inside the taller footer; the extra gap keeps a
        // visible 8px band between the panel and the footer's top edge.
        gap={12}
        topInset={topInset}
        rounded="rounded-lg"
        width={320}
        maxHeight={460}
        autoFocus
        onDismiss={dismiss}
        role="dialog"
        aria-label={t("picker.usage.chip_aria", {
          name: providerLabel,
        })}
        tabIndex={-1}
        className="overflow-y-auto text-content p-0"
      >
        <div className="flex items-center gap-2 px-4 pb-3 pt-3">
          <HarnessIcon
            harness={iconHarness}
            className="size-3.5 shrink-0 text-content/55"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium leading-4">
                {t("picker.usage.heading", { name: providerLabel })}
              </h2>
              <span className="shrink-0 text-[11px] leading-4 text-content/40">
                {updatedLabel(limits, now, t)}
              </span>
            </div>
            {presentation?.sourceLabel ? (
              <p className="mt-0.5 truncate text-[11px] leading-4 text-content/45">
                {presentation.sourceLabel}
              </p>
            ) : null}
            {account ? (
              <p className="mt-0.5 flex min-w-0 items-baseline gap-1.5 truncate text-[11px] leading-4 text-content/45">
                <PrivateEmail email={account.email} />
                {(account.organization ?? account.label) ? (
                  <span className="shrink-0 truncate text-content/30">
                    · {account.organization ?? account.label}
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
          {limits.status === "fetching" ? (
            <RefreshCw
              className="size-3 shrink-0 animate-spin text-content/40"
              strokeWidth={1.75}
              aria-label={t("harness.updates.updating")}
            />
          ) : null}
        </div>

        {limits.status === "error" && windows.length > 0 ? (
          <p className="border-t border-amber-400/15 bg-amber-400/[0.06] px-4 py-2 text-[11px] leading-4 text-amber-700 dark:text-amber-300">
            {t("usage.chip.refresh_failed")}
          </p>
        ) : null}

        {windows.length > 0 ? (
          <div className="divide-y divide-content/8 border-t border-content/8">
            {windows.map((entry) => (
              <UsageWindowRow
                key={entry.key}
                kind={entry.key}
                window={entry.window}
                now={now}
              />
            ))}
          </div>
        ) : (
          <div className="border-t border-content/8">
            <EmptyUsageState limits={limits} loading={loading} />
          </div>
        )}
      </Popover>
    </>
  );
}

function usageWindows(limits: ProviderRateLimits): UsageWindowEntry[] {
  return [
    limits.session
      ? ({ key: "session", window: limits.session } as const)
      : null,
    limits.weekly ? ({ key: "weekly", window: limits.weekly } as const) : null,
    limits.monthly
      ? ({ key: "monthly", window: limits.monthly } as const)
      : null,
  ].filter((entry): entry is UsageWindowEntry => entry != null);
}

/** A window's size, not its reset countdown: the chip is a usage summary. */
function chipWindowLabel(entry: UsageWindowEntry, t: Translate): string {
  if (entry.key === "weekly") return t("picker.usage.short_weekly");
  if (entry.key === "monthly") return t("picker.usage.short_monthly");
  if (entry.window.windowMinutes === DAILY_WINDOW_MINUTES) {
    return t("picker.usage.short_daily");
  }
  return t("picker.usage.short_session");
}

/** A calm accent bar until a window is close to spent. */
export function barClass(pct: number): string {
  const used = clampUsedPercent(pct);
  if (used >= 90) return "bg-red-400/85";
  if (used >= 75) return "bg-amber-400/85";
  return "bg-accent/70";
}

function UsageWindowRow({
  kind,
  window,
  now,
}: {
  kind: UsageWindowEntry["key"];
  window: RateLimitWindow;
  now: number;
}) {
  const { locale, t } = useLocale();
  const { used, remaining } = usagePercentPair(window.usedPercent);
  const title =
    kind === "session" && window.windowMinutes === DAILY_WINDOW_MINUTES
      ? t("picker.usage.limit_daily")
      : kind === "session"
        ? t("picker.usage.limit_session")
        : kind === "weekly"
          ? t("picker.usage.limit_weekly")
          : kind === "monthly"
            ? t("picker.usage.limit_monthly")
            : t("picker.usage.limit_window", {
                window: formatWindowLabel(window.windowMinutes),
              });
  return (
    <section className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[12px] font-medium leading-4 text-content/75">
          {title}
        </h3>
        <span className="shrink-0 text-[12px] font-medium tabular-nums text-content/85">
          {t("picker.usage.used_pct", { pct: `${used}%` })}
        </span>
      </div>
      <div
        className="mt-1.5 h-1 overflow-hidden rounded-full bg-content/8"
        role="progressbar"
        aria-label={`${title} ${t("picker.usage.used_pct", {
          pct: `${used}%`,
        })}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={used}
      >
        {/* The fill and the label both track consumption; remaining sits
            below as the complementary read. */}
        <span
          className={`block h-full rounded-full ${barClass(used)}`}
          style={{ width: `${used}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] leading-4 text-content/45">
        <span className="tabular-nums">
          {t("picker.usage.remaining", { remaining })}
        </span>
        <span
          className="truncate text-right tabular-nums"
          title={
            window.resetsAt == null
              ? undefined
              : new Date(window.resetsAt).toLocaleString(getIntlLocale(locale))
          }
        >
          {window.resetsAt == null
            ? t("picker.usage.window_label", {
                window: formatWindowLabel(window.windowMinutes),
              })
            : formatResetCountdown(window.resetsAt - now)}
        </span>
      </div>
    </section>
  );
}

function updatedLabel(
  limits: ProviderRateLimits,
  now: number,
  t: Translate,
): string {
  if (limits.updatedAt <= 0) return t("picker.usage.updated_details");
  const elapsedMinutes = Math.max(
    0,
    Math.floor((now - limits.updatedAt) / 60_000),
  );
  if (elapsedMinutes === 0) return t("picker.usage.updated_now");
  if (elapsedMinutes < 60)
    return t("picker.usage.updated_m", { m: elapsedMinutes });
  return t("picker.usage.updated_h", {
    h: Math.floor(elapsedMinutes / 60),
  });
}

function EmptyUsageState({
  limits,
  loading,
}: {
  limits: ProviderRateLimits;
  loading: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="px-4 py-6 text-center">
      <p className="text-[12px] font-medium text-content/65">
        {loading
          ? t("picker.usage.loading_state")
          : limits.status === "unavailable"
            ? t("picker.usage.empty_disconnected")
            : t("picker.usage.empty_unavailable")}
      </p>
      {limits.error ? (
        <p className="mx-auto mt-1 max-w-[16rem] text-[11px] leading-4 text-content/45">
          {limits.error}
        </p>
      ) : null}
    </div>
  );
}

function emptyUsageLabel(limits: ProviderRateLimits, t: Translate): string {
  if (limits.status !== "error") return "—";
  const text = limits.error?.toLowerCase() ?? "";
  if (text.includes("expired") || text.includes("sign-in"))
    return t("picker.usage.expired");
  return "—";
}

function MiniBar({ usedPct }: { usedPct: number }) {
  const pct = clampUsedPercent(usedPct);
  return (
    <span
      className="h-1 w-8 shrink-0 overflow-hidden rounded-full bg-content/10"
      aria-hidden
    >
      <span
        className={`block h-full rounded-full ${barClass(pct)}`}
        style={{ width: `${pct}%` }}
      />
    </span>
  );
}
