import type { ReactNode } from "react";

import { getIntlLocale, type Translate } from "../../../shared/lib/locale";
import { resolveModel } from "../model/models";
import { sessionDisplayTitle } from "../model/session";
import type { SessionCardProps, SessionCardView } from "./sessionCardProps";

export function formatGitLabel(repo?: string, branch?: string): string {
  if (repo && branch) return `${repo}/${branch}`;
  return branch || repo || "";
}

export function formatRelative(
  value: number,
  now: number,
  t: Translate,
): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const seconds = Math.max(0, Math.round((now - value) / 1000));
  if (seconds < 60) return t("time.now");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t("time.minutes_short", { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest
      ? `${t("time.hours_short", { count: hours })} ${t("time.minutes_short", {
          count: rest,
        })}`
      : t("time.hours_short", { count: hours });
  }
  const days = Math.floor(hours / 24);
  if (days < 7) return t("time.days_short", { count: days });
  try {
    return dateFormatter(getIntlLocale()).format(value);
  } catch {
    return "";
  }
}

// A card list re-renders every stamp on each session update; keep one
// formatter per locale rather than constructing one per card.
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(locale: string): Intl.DateTimeFormat {
  let formatter = dateFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
    });
    dateFormatters.set(locale, formatter);
  }
  return formatter;
}

export function sessionCardPresentation({
  props,
  t,
  status,
  time,
  previewOpen,
  previewId,
  dragging,
}: {
  props: SessionCardProps;
  t: Translate;
  status: ReactNode;
  time: string;
  previewOpen: boolean;
  previewId: string;
  dragging: boolean;
}): {
  view: SessionCardView;
  orchestrationExpanded: boolean;
  surfaceClassName: string;
} {
  const {
    session,
    isActive,
    isSelected,
    busy,
    done,
    linkedUpdate,
    needsApproval,
    dropTarget,
    compact = false,
    dense = false,
    nested = false,
    startedCount = 0,
    startedOpen = false,
    startedInView = false,
    modelInFooter = false,
    statusLabel,
    project,
  } = props;
  const orchestration = session.orchestration;
  const draft = !!session.draft;
  const orchestrationExpanded =
    !!orchestration && (isActive || isSelected || busy);
  // An orchestrator or /operator thread opens a rail of work below it.
  const expandable =
    dense &&
    !nested &&
    ((!!orchestration && !orchestrationExpanded) ||
      (startedCount > 0 && !startedOpen));
  const headerRow = !(compact && !orchestrationExpanded) && !modelInFooter;
  const paddingY = dense
    ? "py-[3px]"
    : orchestrationExpanded
      ? compact
        ? "pb-2.5 pt-2"
        : "pb-2.5 pt-2.5"
      : compact
        ? "py-2"
        : "py-2.5";

  return {
    view: {
      dense,
      nested,
      isActive,
      isSelected,
      busy,
      done,
      draft,
      linkedUpdate,
      needsApproval,
      modelInFooter,
      startedCount,
      expandable,
      markHover: expandable ? " group-hover:hidden" : "",
      headerRow,
      title: sessionDisplayTitle(session.title, session.harness, t),
      model:
        compact && !orchestrationExpanded
          ? null
          : resolveModel(session.harness, session.model).name,
      gitLabel: session.worktreeRemoved
        ? t("git.branch.none_selected")
        : formatGitLabel(session.repo, session.branch),
      time,
      statusLabel,
      project,
      status,
      previewOpen,
      previewId,
      orchestrationExpanded,
    },
    orchestrationExpanded,
    surfaceClassName: sessionCardSurfaceClassName({
      dense,
      nested,
      dragging,
      dropTarget,
      isSelected,
      isActive,
      needsApproval,
      draft,
      orchestrationExpanded,
      startedInView,
      paddingY,
    }),
  };
}

export function sessionCardSurfaceClassName({
  dense,
  nested,
  dragging,
  dropTarget,
  isSelected,
  isActive,
  needsApproval,
  draft,
  orchestrationExpanded,
  startedInView,
  paddingY,
}: {
  dense: boolean;
  nested: boolean;
  dragging: boolean;
  dropTarget?: boolean;
  isSelected: boolean;
  isActive: boolean;
  needsApproval: boolean;
  draft: boolean;
  orchestrationExpanded: boolean;
  startedInView: boolean;
  paddingY: string;
}): string {
  const horizontalPadding = nested ? "px-1.5" : dense ? "px-2" : "px-[11px]";
  const state = dropTarget
    ? "text-content border-transparent"
    : isSelected
      ? `bg-selection-strong text-content ${
          draft ? "border-content/30 border-dashed" : "border-transparent"
        }`
      : needsApproval
        ? "bg-content/20 text-content border-content/30 border-dashed"
        : isActive
          ? `bg-selection text-content ${
              draft
                ? "border-content/30 border-dashed"
                : "border-selection-emphasis"
            }`
          : draft
            ? "border-content/25 border-dashed text-content/80 hover:bg-content/[0.055] hover:text-content"
            : `text-content/80 hover:text-content border-transparent ${
                orchestrationExpanded && !dense
                  ? "bg-content/5 hover:bg-content/10"
                  : startedInView
                    ? "bg-content/5"
                    : "hover:bg-content/[0.055]"
              }`;

  return `relative border flex w-full cursor-default select-none touch-none flex-col rounded-lg transition-colors duration-150 motion-reduce:transition-none ${horizontalPadding} text-left ${paddingY} ${
    dragging ? "opacity-40" : ""
  } ${state}`;
}
