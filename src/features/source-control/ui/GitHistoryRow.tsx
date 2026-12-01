import { useMemo } from "react";
import { GitBranch } from "../../../shared/ui/icons";
import { getIntlLocale, useLocale } from "../../../shared/lib/locale";
import type { GitHistoryCommit } from "../../../platform/tauri/fs";
import {
  GRAPH_ROW_PX,
  SWIMLANE_WIDTH,
  historyItemGraph,
  type GraphRef,
  type HistoryItemViewModel,
} from "../model/gitGraph";

const HISTORY_ROW_PX = 44;
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function shortDate(date: Date, locale = getIntlLocale()): string {
  let formatter = dateFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
    });
    dateFormatters.set(locale, formatter);
  }
  return formatter.format(date);
}

function softHistoryColor(color: string): string {
  return `color-mix(in oklab, ${color} var(--git-history-color-strength, 70%), var(--color-content))`;
}

export function GitHistoryRow({
  commit,
  row,
  active,
  detailed,
  filtered,
  onOpen,
}: {
  commit: GitHistoryCommit;
  row: HistoryItemViewModel;
  active: boolean;
  detailed: boolean;
  filtered: boolean;
  onOpen: (pin?: boolean) => void;
}) {
  const { locale } = useLocale();
  const intlLocale = getIntlLocale(locale);
  const height = detailed ? HISTORY_ROW_PX : GRAPH_ROW_PX;
  const graph = useMemo(() => historyItemGraph(row, height), [row, height]);
  const badge = row.refs.find((ref) => ref.color) ?? row.refs[0];
  // Typing in history search re-renders every row; date formatting is stable
  // for a commit and locale, so keep it out of that path.
  const { validDate, longDate, isoDate, shortDateLabel } = useMemo(() => {
    const value = new Date(commit.timestamp * 1000);
    const valid = Number.isFinite(value.getTime());
    return {
      validDate: valid,
      longDate: valid ? value.toLocaleString(intlLocale) : "",
      isoDate: valid ? value.toISOString() : "",
      shortDateLabel: valid ? shortDate(value, intlLocale) : "",
    };
  }, [commit.timestamp, intlLocale]);
  return (
    <li className="min-w-0 overflow-visible" style={{ height }}>
      <button
        type="button"
        title={`${commit.shortSha} ${commit.subject}${commit.author ? ` — ${commit.author}` : ""}${validDate ? `\n${longDate}` : ""}${commit.refs.length ? `\n${commit.refs.map((ref) => ref.name).join(", ")}` : ""}`}
        onClick={() => onOpen()}
        onDoubleClick={() => onOpen(true)}
        aria-pressed={active}
        style={{ height }}
        className={`git-history-item flex min-w-0 w-full items-stretch overflow-visible rounded-none text-left ${detailed ? "pr-3 pl-1" : "pr-2"} ${
          row.kind === "HEAD" ? "is-head" : ""
        } ${
          active
            ? "is-selected bg-selection text-content"
            : "text-content hover:bg-content/5"
        }`}
      >
        <svg
          aria-hidden
          className="git-history-graph pointer-events-none block shrink-0 overflow-visible"
          width={filtered ? SWIMLANE_WIDTH * 2 : graph.width}
          height={graph.height}
          overflow="visible"
        >
          {!filtered &&
            graph.paths.map((path, pathIndex) => (
              <path
                key={pathIndex}
                d={path.d}
                fill="none"
                stroke={detailed ? softHistoryColor(path.color) : path.color}
                strokeOpacity={
                  detailed ? "var(--git-history-line-opacity, 0.8)" : undefined
                }
                strokeWidth={
                  detailed
                    ? `var(--git-history-line-width, ${path.strokeWidth}px)`
                    : path.strokeWidth
                }
                strokeLinecap="round"
              />
            ))}
          {graph.circles.map((circle, circleIndex) => (
            <circle
              key={circleIndex}
              cx={filtered ? SWIMLANE_WIDTH : circle.cx}
              cy={circle.cy}
              r={circle.r}
              fill={
                circle.fill
                  ? detailed
                    ? softHistoryColor(circle.fill)
                    : circle.fill
                  : "none"
              }
              strokeWidth={circle.strokeWidth}
            />
          ))}
        </svg>
        {detailed ? (
          <span className="ml-1 flex min-w-0 flex-1 flex-col justify-center gap-0.5 overflow-hidden">
            <span className="flex min-w-0 items-center gap-1">
              <span
                className={`min-w-0 flex-1 truncate text-[12px] leading-4 ${row.kind === "HEAD" ? "font-medium" : ""}`}
              >
                {commit.subject || commit.shortSha}
              </span>
              {badge ? <RefPill refInfo={badge} /> : null}
            </span>
            <span className="flex min-w-0 items-center gap-1.5 text-[10px] leading-3.5 text-content/40">
              <span className="min-w-0 flex-1 truncate">{commit.author}</span>
              {validDate ? (
                <time className="shrink-0" dateTime={isoDate}>
                  {shortDateLabel}
                </time>
              ) : null}
              <span className="shrink-0 font-mono text-content/30">
                {commit.shortSha}
              </span>
            </span>
          </span>
        ) : (
          <>
            <span className="ml-1 flex min-w-0 flex-1 items-center overflow-hidden">
              <span
                className={`min-w-0 truncate text-[12px] leading-[22px] ${
                  row.kind === "HEAD" ? "font-semibold" : ""
                }`}
              >
                {commit.subject || commit.shortSha}
              </span>
              {commit.author ? (
                <span className="ml-2 min-w-0 shrink truncate text-[12px] leading-[22px] text-content/45">
                  {commit.author}
                </span>
              ) : null}
            </span>
            {badge ? <RefPill refInfo={badge} /> : null}
          </>
        )}
      </button>
    </li>
  );
}

function RefPill({ refInfo }: { refInfo: GraphRef }) {
  const local = refInfo.kind === "local";
  return (
    <span
      className={`ml-1 flex h-3.5 min-w-0 max-w-[6.5rem] shrink-0 self-center items-center gap-0.5 truncate rounded-full px-1.5 text-[10px] leading-none ${
        refInfo.color ? "" : "bg-content/10 text-content/55"
      }`}
      style={
        refInfo.color
          ? {
              backgroundColor: refInfo.color,
              color: "var(--color-background-base)",
            }
          : undefined
      }
    >
      {local ? (
        <GitBranch className="size-2.5 shrink-0" strokeWidth={2} />
      ) : null}
      <span className="min-w-0 truncate">{refInfo.name}</span>
    </span>
  );
}
