import { useId, useRef, useState } from "react";

import type { Translate } from "../../../shared/lib/locale";
import { Share } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { OrchestrationSidebarAgents } from "../../orchestration/ui/OrchestrationSidebarAgents";
import {
  orchestrationTaskLabel,
  type OrchestrationSummary,
} from "../../orchestration/model/orchestrationSummary";
import { HarnessIcon } from "./HarnessIcon";
import type { SessionCardSelection } from "./sessionCardProps";

/** The orchestrator mark and its hover/focus list of agents. */
export function SessionCardOrchestrationBadge({
  sessionId,
  summary,
  onSelect,
  t,
}: {
  sessionId: string;
  summary: OrchestrationSummary;
  onSelect: (sessionId: string, event: SessionCardSelection) => void;
  t: Translate;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const done = summary.tasks.filter(
    (task) => task.status === "completed",
  ).length;

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        data-no-drag
        data-tauri-drag-region="false"
        data-orchestration-icon
        aria-label={
          summary.tasks.length === 1
            ? t("shell.sidebar.orchestrator_one", {
                count: summary.tasks.length,
                done,
              })
            : t("shell.sidebar.orchestrator", {
                count: summary.tasks.length,
                done,
              })
        }
        aria-describedby={open ? tooltipId : undefined}
        onPointerDown={(event) => event.stopPropagation()}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(false);
          onSelect(sessionId, event);
        }}
        className="grid size-5 shrink-0 place-items-center rounded-md text-fuchsia-300/65 hover:bg-content/10 hover:text-fuchsia-200/90"
      >
        <Share aria-hidden className="size-3" />
      </button>
      <Popover
        open={open}
        anchor={rootRef}
        side="right"
        align="end"
        width={248}
        maxHeight={320}
        role="tooltip"
        id={tooltipId}
        className="pointer-events-none overflow-y-auto p-2.5"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-semibold text-content/85">
            {t("shell.sidebar.subagents")}
          </span>
          <span className="shrink-0 text-[10px] tabular-nums text-content/45">
            {done}/{summary.tasks.length} done
          </span>
        </div>
        <div className="mt-1.5 flex flex-col gap-0.5">
          {summary.tasks.map((task) => {
            const label = orchestrationTaskLabel(task, summary, t);
            return (
              <div
                key={task.sessionId}
                className="flex min-w-0 items-center gap-1.5 rounded-md px-1 py-1"
              >
                <HarnessIcon
                  harness={task.harness}
                  className="size-3.5 shrink-0 opacity-75"
                />
                <span className="min-w-0 flex-1 truncate text-[11px] text-content/75">
                  {task.title}
                </span>
                <span
                  className={`shrink-0 text-[10px] ${
                    task.needsInput ||
                    task.status === "failed" ||
                    task.status === "blocked" ||
                    task.status === "interrupted"
                      ? "text-amber-400"
                      : label === "Working"
                        ? "text-accent"
                        : task.status === "completed"
                          ? "text-emerald-400"
                          : "text-content/45"
                  }`}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </Popover>
    </div>
  );
}

/** The agent rail under a dense lead card. */
export function SessionCardOrchestrationTree({
  sessionId,
  summary,
  open,
  animateIn,
}: {
  sessionId: string;
  summary: OrchestrationSummary;
  open: boolean;
  animateIn: boolean;
}) {
  return (
    <RevealHeight open={open} animateIn={animateIn}>
      {/* One item, padding and all, for the reveal to grow. */}
      <div>
        <OrchestrationSidebarAgents
          leadId={sessionId}
          summary={summary}
          variant="tree"
        />
      </div>
    </RevealHeight>
  );
}
