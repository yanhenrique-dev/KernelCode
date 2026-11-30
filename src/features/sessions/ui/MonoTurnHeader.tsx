import { useMemo, type ReactNode } from "react";

import type { MonoLook } from "../../monos/model/mono";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { useLocale } from "../../../shared/lib/locale";
import { monoWorkStatus } from "../model/monoWorkStatus";
import type { Block, HarnessId } from "../model/session";
import { needsApproval } from "../model/transcriptActivity";
import { HarnessIcon } from "./HarnessIcon";
import { MonoWorkTicker } from "./MonoWorkTicker";
import { ActivityPhaseIcon } from "./TranscriptActivity";

export function MonoSignaturePill({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-content/[0.07] py-0.5 pr-3 pl-2">
      {children}
    </span>
  );
}

/** The live ticker shares the identity line instead of adding a work row. */
export function MonoTurnHeader({
  blocks,
  title,
  name,
  harness,
  agentMascot,
  active,
  live,
  waitingForAnswers,
  backgroundTasks,
  onShowWork,
  workExpanded,
  searchCurrent,
}: {
  blocks: Block[];
  title: ReactNode;
  name?: string;
  harness?: HarnessId;
  agentMascot?: Pick<MonoLook, "mascot" | "color">;
  active: boolean;
  live: boolean;
  waitingForAnswers: boolean;
  backgroundTasks?: string[];
  onShowWork?: () => void;
  workExpanded?: boolean;
  searchCurrent: boolean;
}) {
  const { t } = useLocale();
  const activity = useMemo(
    () => blocks.filter((block) => !block.internal && !block.draft),
    [blocks],
  );
  let status = useMemo(
    () => monoWorkStatus(activity, active, t),
    [activity, active, t],
  );
  if (active && waitingForAnswers && !activity.some(needsApproval)) {
    status = {
      ...status,
      key: "question",
      label: t("transcript.waiting_answers_live"),
    };
  } else if (active && backgroundTasks?.length && status.kind === "think") {
    status = {
      ...status,
      key: "background",
      label:
        backgroundTasks.length === 1
          ? t("transcript.waiting_background_one")
          : t("transcript.waiting_background_other", {
              count: backgroundTasks.length,
            }),
    };
  }
  const mark = agentMascot ? (
    <ProjectMascot
      project={agentMascot.mascot}
      name={agentMascot.mascot}
      color={agentMascot.color}
      className="size-4 shrink-0"
    />
  ) : harness ? (
    <HarnessIcon harness={harness} className="size-3.5 shrink-0" />
  ) : (
    <ActivityPhaseIcon kind={status.kind} />
  );
  const ticker = (
    <MonoWorkTicker status={{ ...status, active: live }} showIcon={false} />
  );
  return (
    <div
      data-mono-work
      data-transcript-search-item
      data-transcript-search-current={searchCurrent || undefined}
      className="flex min-w-0 items-center gap-1.5 px-4 py-1 font-sans text-sm text-content/50"
    >
      {active ? (
        <>
          {agentMascot ? (
            // The pill holds the Mono's signature from the first token on;
            // the ticker runs beside it.
            <>
              <span className="max-w-[45%] shrink-0">
                <MonoSignaturePill>
                  {mark}
                  {name ? (
                    <span className="min-w-0 truncate font-medium text-content/80">
                      {name}
                    </span>
                  ) : null}
                </MonoSignaturePill>
              </span>
              <span aria-hidden className="shrink-0 text-content/25">
                ·
              </span>
            </>
          ) : (
            <>
              {mark}
              {name ? (
                <>
                  <span className="max-w-[45%] truncate">{name}</span>
                  <span aria-hidden className="shrink-0 text-content/25">
                    ·
                  </span>
                </>
              ) : null}
            </>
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
              className="min-w-0 flex-1 cursor-pointer text-left outline-none transition-opacity duration-150 hover:opacity-70 focus-visible:opacity-70"
            >
              {ticker}
            </button>
          ) : (
            <div className="min-w-0 flex-1">{ticker}</div>
          )}
        </>
      ) : agentMascot ? (
        <MonoSignaturePill>
          {mark}
          <span className="min-w-0 truncate">{title}</span>
        </MonoSignaturePill>
      ) : (
        <>
          {mark}
          <span className="min-w-0 truncate">{title}</span>
        </>
      )}
    </div>
  );
}
