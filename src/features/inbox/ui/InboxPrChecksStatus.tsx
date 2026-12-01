import { useLocale } from "../../../shared/lib/locale";
import {
  AlertCircle,
  CheckCircle,
  CircleDashed,
  CircleHelp,
  CircleX,
  LoaderCircle,
  Minus,
  type IconComponent,
} from "../../../shared/ui/icons";
import type {
  GithubPrChecksOverall,
  GithubPrCheckState,
} from "../model/githubPrChecks";

const TAB =
  "relative flex h-9 items-center gap-1.5 text-[12px] leading-none select-none";

export const REFRESH_BUTTON =
  "grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-content/45";

function overallMark(overall: GithubPrChecksOverall): {
  Icon: IconComponent;
  className: string;
} {
  switch (overall.kind) {
    case "loading":
      return { Icon: LoaderCircle, className: "animate-spin motion-reduce:animate-none text-content/45" };
    case "error":
      return { Icon: AlertCircle, className: "text-rose-400/90" };
    case "fail":
      return { Icon: CircleX, className: "text-rose-400/90" };
    case "pending":
      return {
        Icon: LoaderCircle,
        className: "animate-spin motion-reduce:animate-none text-amber-400/70",
      };
    case "pass":
      return { Icon: CheckCircle, className: "text-emerald-400/90" };
    case "neutral":
      return { Icon: CircleDashed, className: "text-content/45" };
  }
}

export function checkMark(state: GithubPrCheckState): {
  Icon: IconComponent;
  className: string;
} {
  switch (state) {
    case "pass":
      return { Icon: CheckCircle, className: "text-emerald-400/90" };
    case "fail":
      return { Icon: CircleX, className: "text-rose-400/90" };
    case "pending":
      return { Icon: LoaderCircle, className: "animate-spin motion-reduce:animate-none text-content/55" };
    case "cancel":
      return { Icon: Minus, className: "text-content/45" };
    case "unknown":
      return { Icon: CircleHelp, className: "text-content/45" };
    case "skipping":
      return { Icon: CircleDashed, className: "text-content/40" };
  }
}

/** The Checks tab: label plus an overall mark whose name spells out the counts. */
export function PrChecksTab({
  overall,
  selected,
  onSelect,
}: {
  overall: GithubPrChecksOverall;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useLocale();
  const mark = overallMark(overall);
  const label = t("checks.tab_aria", { value: overall.description });
  const failClass =
    mark.className.split(" ").find((entry) => entry.startsWith("text-")) ?? "";
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={label}
      title={label}
      onClick={onSelect}
      className={`${TAB} ${selected ? "text-content" : "text-content/50 hover:text-content"}`}
    >
      <span className="leading-none">{t("inbox.checks.label")}</span>
      <mark.Icon
        className={`size-3.5 shrink-0 ${mark.className}`}
        strokeWidth={1.75}
      />
      {overall.kind === "fail" ? (
        <span className={`tabular-nums leading-none ${failClass}`}>
          {overall.failed}
        </span>
      ) : null}
      {selected ? (
        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-content" />
      ) : null}
    </button>
  );
}
