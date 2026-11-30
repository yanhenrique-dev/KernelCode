import {
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ChevronRight } from "../../../../shared/ui/icons";
import { Shimmer } from "../../../../shared/ui/Shimmer";
import { useLocale } from "../../../../shared/lib/locale";
import type { ApprovalDecision } from "../../../../integrations/harness";
import { kernelcodeWorkSummary } from "../../model/kernelcodeToolCall";
import type { Block } from "../../model/session";
import {
  activityPhaseTitle,
  buildActivityPhases,
  isQuestionTool,
  needsApproval,
  type ActivityPhase,
} from "../../model/transcriptActivity";
import { AgentMarkdown } from "../AgentMarkdown";
import {
  headlineHasMore,
  PhaseStep,
  useLivePhaseScroll,
  useStepQueue,
} from "../ActivityPhaseParts";
import { TranscriptVisibility } from "../transcriptVisibility";
import { KernelCodeMark } from "../TranscriptToolCall";
import { ActivityPhaseIcon } from "./activityFacts";
import { ActivityRow } from "./ActivityRows";

/*
 * Tool calls often land in a burst. Each arrival waits for the one before it
 * to finish its whole entrance — rail, branch, row — before starting its own.
 * The first few play at STEP_ENTRANCE_MS; a queue running past
 * STEP_QUEUE_CALM_MS plays the rest faster, down to STEP_ENTRANCE_MIN_MS by
 * STEP_QUEUE_MS, so a long burst still catches up.
 */
/** How long after its tab returns a group's arriving steps count as history. */
const STEP_CATCH_UP_MS = 400;

/**
 * The turn's work as phases. Related reasoning and calls stay together while
 * assistant prose remains outside as full-size transcript text. The phase the
 * agent is in stays open, with new steps scrolling inside a short window; the
 * moment it moves on the phase folds back to its header.
 */
export type ActivityPhasesProps = {
  blocks: Block[];
  cwd?: string;
  done?: boolean;
  /** False inside a nested panel, which supplies its own gutter. */
  padded?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
};

export const ActivityPhases = memo(function ActivityPhases({
  blocks,
  cwd,
  done,
  padded = true,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: ActivityPhasesProps) {
  const phases = useMemo(() => buildActivityPhases(blocks), [blocks]);

  return (
    <div className={`flex min-w-0 flex-col gap-1 ${padded ? "px-4" : ""}`}>
      {phases.map((phase, index) => (
        <ActivityPhaseGroup
          key={phase.id}
          phase={phase}
          cwd={cwd}
          active={!done && index === phases.length - 1}
          onApproval={onApproval}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      ))}
    </div>
  );
}, sameActivity);

/**
 * A settled group is the same calls it was on the last token. Comparing the
 * blocks themselves keeps every earlier turn out of the streaming re-render,
 * which is most of what makes a long transcript stutter while the agent works.
 */
export function sameActivity(
  a: ActivityPhasesProps,
  b: ActivityPhasesProps,
): boolean {
  return (
    a.cwd === b.cwd &&
    a.done === b.done &&
    a.padded === b.padded &&
    a.onApproval === b.onApproval &&
    a.onOpenFile === b.onOpenFile &&
    a.onOpenDiff === b.onOpenDiff &&
    a.blocks.length === b.blocks.length &&
    a.blocks.every((block, index) => block === b.blocks[index])
  );
}

/**
 * One phase: a header the whole group hangs off, and the steps under it on a
 * rail. Folding is automatic — the group opens while it is the live one and
 * closes when the agent moves on — until you click, after which it stays where
 * you put it. A step still waiting on you keeps the group open regardless.
 * While live, the open body stays a short scrolling window pinned to the
 * newest step; after the turn settles an opened group is full height again.
 */
/** Outlives the 260ms grid collapse in `.zen-phase-body[data-open="false"]`. */
export const PHASE_EXIT_MS = 320;

function ActivityPhaseGroup({
  phase,
  cwd,
  active,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: {
  phase: ActivityPhase;
  cwd?: string;
  active: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const { t } = useLocale();
  const [override, setOverride] = useState<boolean | null>(null);
  const waiting = phase.steps.some(needsApproval);
  const open = waiting || (override ?? active);
  // The body's grid collapses in CSS, but only while its children exist. Keep
  // them mounted through the exit so closing animates instead of vanishing in
  // one frame; PHASE_EXIT_MS outlives the 260ms collapse in index.css.
  const [bodyMounted, setBodyMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setBodyMounted(true);
      return;
    }
    const timer = setTimeout(() => setBodyMounted(false), PHASE_EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);
  const [liveScroller, setLiveScroller] = useState<HTMLDivElement | null>(null);
  // A hidden tab stays as it was, open and live, so coming back neither
  // unfolds the group again nor plays in the steps that ran meanwhile. Those
  // land a render or two after the tab shows, once the app delivers what it
  // held back, so the return is a short window rather than one render. The
  // detached window lost its offset, so it pins again on return.
  const visible = useContext(TranscriptVisibility);
  const wasVisible = useRef(visible);
  const returnedAt = useRef(-Infinity);
  const returning =
    !visible ||
    !wasVisible.current ||
    performance.now() - returnedAt.current < STEP_CATCH_UP_MS;
  useLayoutEffect(() => {
    if (visible && !wasVisible.current) returnedAt.current = performance.now();
    wasVisible.current = visible;
  }, [visible]);
  useLivePhaseScroll(liveScroller, active && open && visible, phase.steps);
  // Steps already here when the group mounted, that landed while it was
  // folded, or while its tab was hidden, are history: only a step you watch
  // arrive gets the entrance.
  const settled = useRef<Set<Block["id"]> | null>(null);
  settled.current ??= new Set(phase.steps.map((step) => step.id));
  useEffect(() => {
    for (const step of phase.steps) settled.current?.add(step.id);
  }, [phase.steps]);
  const turnFor = useStepQueue();
  const title = activityPhaseTitle(phase, active, t);
  const kernelCodePhase = !!kernelcodeWorkSummary(phase.steps, active, t);
  // Opening a group on purpose is also how you read the line that titled it,
  // whole. The auto-open while it runs is a live view, not a reading one, and
  // a one-line note the header already shows in full has nothing to add.
  const headline =
    override === true && phase.headline && headlineHasMore(phase.headline)
      ? phase.headline
      : undefined;
  const inert = phase.steps.length === 0 && !headlineHasMore(phase.headline);

  // A lone call the agent never introduced is not a group: a header repeating
  // the single row under it says nothing twice.
  if (!phase.headline && phase.steps.length === 1) {
    return (
      <div className="flex min-w-0 items-start gap-1.5">
        {kernelCodePhase || isQuestionTool(phase.steps[0]) ? null : (
          <ActivityPhaseIcon kind={phase.kind} className="mt-[7px]" />
        )}
        <div className="min-w-0 flex-1">
          <ActivityRow
            block={phase.steps[0]}
            cwd={cwd}
            live={active}
            onApproval={onApproval}
            onOpenFile={onOpenFile}
            onOpenDiff={onOpenDiff}
          />
        </div>
      </div>
    );
  }

  const label = active ? (
    <Shimmer className="min-w-0 truncate font-sans text-sm" duration={1.6}>
      {title}
    </Shimmer>
  ) : (
    // Dimmed to sit with the icons: the work is chrome around the answer, and
    // only the answer reads at full strength.
    <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/50 transition-colors duration-200 group-hover:text-content/80">
      {title}
    </span>
  );

  // A line the agent wrote with nothing under it is just that line.
  if (inert) {
    return (
      <div className="flex min-w-0 items-center gap-1.5 py-1">
        <ActivityPhaseIcon kind={phase.kind} />
        {label}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-label={
          open
            ? t("transcript.steps_hide", { title })
            : t("transcript.steps_show", { title })
        }
        onClick={() => setOverride(!open)}
        className="group flex w-full min-w-0 items-center gap-1.5 py-1 text-left"
      >
        {/*
         * The two icons share one 14px box, so the swap is instant: fading
         * between them leaves both half-drawn on top of each other.
         */}
        <span className="relative flex size-3.5 shrink-0 items-center justify-center">
          {kernelCodePhase ? (
            <KernelCodeMark className="size-3.5 group-hover:opacity-0" />
          ) : (
            <ActivityPhaseIcon
              kind={phase.kind}
              className="group-hover:opacity-0"
            />
          )}
          <ChevronRight aria-hidden
            className={`absolute size-3.5 text-content/45 opacity-0 transition-transform duration-200 group-hover:opacity-100 ${
              open ? "rotate-90" : ""
            }`}
            strokeWidth={1.75}
          />
        </span>
        {label}
      </button>
      <div className="zen-phase-body" data-open={open}>
        {bodyMounted ? (
          <div
            ref={setLiveScroller}
            className={active || !open ? "zen-phase-live" : undefined}
          >
            <div className="flex min-w-0 flex-col">
              {headline ? (
                <div className="zen-phase-step py-1">
                  <AgentMarkdown
                    className={
                      headline.role === "reasoning"
                        ? "agent-reasoning"
                        : undefined
                    }
                    text={headline.text}
                    cwd={cwd}
                    onOpenFile={onOpenFile}
                  />
                </div>
              ) : null}
              {phase.steps.map((block) => {
                const arriving =
                  active && !returning && !settled.current?.has(block.id);
                return (
                  <PhaseStep
                    key={block.id}
                    live={active}
                    turn={arriving ? turnFor(block.id) : undefined}
                  >
                    <ActivityRow
                      block={block}
                      cwd={cwd}
                      live={active}
                      onApproval={onApproval}
                      onOpenFile={onOpenFile}
                      onOpenDiff={onOpenDiff}
                    />
                  </PhaseStep>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
