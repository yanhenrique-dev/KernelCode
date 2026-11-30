import {
  Bot,
  ChevronRight,
  Minus,
  PenLine,
  Search,
  Terminal,
  Wrench,
} from "../../../shared/ui/icons";
import {
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { AgentMarkdown } from "./AgentMarkdown";
import { Shimmer } from "../../../shared/ui/Shimmer";
import { ActivityToolRow, KernelCodeMark } from "./TranscriptToolCall";
import { ownStepBlock, useToolDetail } from "./useToolDetail";
import { formatAgentType } from "../../../integrations/harness/core/preview";
import { kernelcodeWorkSummary } from "../model/kernelcodeToolCall";
import type { ApprovalDecision } from "../../../integrations/harness";
import type { AgentStep, Block, InterjectionMeta } from "../model/session";
import {
  activityPhaseTitle,
  buildActivityPhases,
  isFailedStatus,
  isQuestionTool,
  isProseBlock,
  isSubagentBlock,
  isThinkingBlock,
  needsApproval,
  proseSummary,
  subagentBrief,
  subagentModelName,
  subagentName,
  subagentReport,
  toolCallState,
  type ActivityPhase,
  type ActivityPhaseKind,
  type ToolCallState,
} from "../model/transcriptActivity";
import {
  t as translate,
  useLocale,
  type Translate,
} from "../../../shared/lib/locale";
import { useNow } from "../../../shared/lib/useNow";
import { TranscriptVisibility } from "./transcriptVisibility";

import {
  ActivityArticleBlock,
  headlineHasMore,
  PhaseStep,
  useLivePhaseScroll,
  useStepQueue,
} from "./ActivityPhaseParts";
// Compatibility bridge: new consumers import the pure helpers directly from
// ActivityPhaseParts; this re-export stays for callers outside this directory.
export { followsAfterScroll, scrollClampedToBottom } from "./ActivityPhaseParts";

const enTranslate: Translate = (key, vars) => translate("en", key, vars);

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
 * Hold the reader's place while turns above the viewport change height. The
 * scroller opts out of native scroll anchoring, so late markdown, image or
 * disclosure sizing above the viewport needs an explicit correction. Loaded
 * turns use their real heights; scrolling alone must not cause corrections.
 */
export function useTurnScrollAnchor(
  el: HTMLDivElement | null,
  enabled: boolean,
  stickToBottom: RefObject<boolean>,
  onAdjust: (el: HTMLElement) => void,
) {
  useLayoutEffect(() => {
    const inner = el?.querySelector("[data-transcript-content]");
    if (!enabled || !el || !inner) return;
    const heights = new WeakMap<Element, number>();
    const resize = new ResizeObserver((entries) => {
      // A parked transcript's scroller is detached and measures zero.
      if (!el.isConnected) return;
      const viewportTop = el.getBoundingClientRect().top;
      let shift = 0;
      let precedingDelta = 0;
      const byTurn = new Map(entries.map((entry) => [entry.target, entry]));
      // Entries can arrive out of order. Later turns already include the
      // height corrections of earlier turns in their new layout position.
      for (const turn of inner.children) {
        const entry = byTurn.get(turn);
        if (!entry) continue;
        const height =
          entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
        const previous = heights.get(entry.target);
        heights.set(entry.target, height);
        if (previous === undefined || stickToBottom.current) continue;
        // Only turns that sat wholly above the view. A turn the reader is
        // looking at grows downward from where they are reading.
        const top = entry.target.getBoundingClientRect().top - precedingDelta;
        if (top + previous <= viewportTop) shift += height - previous;
        precedingDelta += height - previous;
      }
      if (shift) {
        el.scrollTop += shift;
        onAdjust(el);
      }
    });
    let observed = new WeakSet<Element>();
    const observeTurns = () => {
      for (const turn of inner.children) {
        if (observed.has(turn) || !turn.classList.contains("transcript-turn"))
          continue;
        observed.add(turn);
        resize.observe(turn);
      }
    };
    const mutations = new MutationObserver((records) => {
      // Removal is rare (a rewind or edit), so start over rather than hold
      // detached turns. Re-observed turns report the height already stored.
      if (records.some((record) => record.removedNodes.length > 0)) {
        resize.disconnect();
        observed = new WeakSet();
      }
      observeTurns();
    });
    mutations.observe(inner, { childList: true });
    observeTurns();
    return () => {
      mutations.disconnect();
      resize.disconnect();
    };
  }, [el, enabled, stickToBottom, onAdjust]);
}

/**
 * Keep a live phase body on its newest step. Pinning happens in layout
 * before paint so the window follows without a visible hitch; only a real
 * wheel away from the bottom pauses that.
 */
/** Full turn activity in transcript order, without the chat's work folding. */
export function MonoActivityTrail({
  blocks,
  live = false,
  cwd,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: Omit<ActivityPhasesProps, "done" | "padded"> & { live?: boolean }) {
  const { t } = useLocale();
  const steps = blocks.filter(
    (block) =>
      !block.internal &&
      !block.draft &&
      block.role !== "user" &&
      block.role !== "handoff" &&
      (block.text.trim() ||
        block.tool ||
        block.image ||
        block.taskList ||
        block.plan),
  );
  // What it said reads as text; the work between hangs on a short timeline.
  const segments: { prose: boolean; blocks: Block[] }[] = [];
  for (const block of steps) {
    const prose = isProseBlock(block);
    const last = segments[segments.length - 1];
    if (last && !prose && !last.prose) last.blocks.push(block);
    else segments.push({ prose, blocks: [block] });
  }
  return (
    <ol
      aria-label={t("transcript.activity_aria")}
      className="flex min-w-0 flex-col gap-3"
    >
      {segments.map((segment) => {
        const first = segment.blocks[0];
        if (segment.prose)
          return (
            <li
              key={first.id}
              data-mono-activity-block={first.id}
              className="mono-activity-prose min-w-0 px-1 text-content/80"
            >
              <AgentMarkdown
                text={first.text}
                cwd={cwd}
                onOpenFile={onOpenFile}
                className="mono-run-report"
              />
            </li>
          );
        return (
          <li
            key={first.id}
            className="mono-activity-steps flex min-w-0 flex-col px-1"
          >
            {segment.blocks.map((block, step) => (
              <div
                key={block.id}
                data-mono-activity-block={block.id}
                className="relative min-w-0 pl-4"
              >
                {/* The rail runs between the steps' dots, not past the ends. */}
                <span
                  aria-hidden="true"
                  className={`absolute left-[2.5px] w-px bg-content/12 ${
                    step === 0 ? "top-[13px]" : "top-0"
                  } ${
                    step === segment.blocks.length - 1 ? "h-[13px]" : "bottom-0"
                  } ${segment.blocks.length === 1 ? "hidden" : ""}`}
                />
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-[10px] size-1.5 rounded-full bg-content/25"
                />
                {block.role === "plan" ||
                block.role === "tasks" ||
                block.role === "image" ? (
                  <ActivityArticleBlock block={block} />
                ) : (
                  <ActivityRow
                    block={block}
                    live={live}
                    cwd={cwd}
                    onApproval={onApproval}
                    onOpenFile={onOpenFile}
                    onOpenDiff={onOpenDiff}
                  />
                )}
              </div>
            ))}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The plan, task list and image blocks a trail shows in full. They keep the
 * transcript's markup for those roles; a trail wires no plan actions.
 */
/**
 * One phase: a header the whole group hangs off, and the steps under it on a
 * rail. Folding is automatic — the group opens while it is the live one and
 * closes when the agent moves on — until you click, after which it stays where
 * you put it. A step still waiting on you keeps the group open regardless.
 * While live, the open body stays a short scrolling window pinned to the
 * newest step; after the turn settles an opened group is full height again.
 */
/** Outlives the 260ms grid collapse in `.zen-phase-body[data-open="false"]`. */
const PHASE_EXIT_MS = 320;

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

export function SubagentStack({
  blocks,
  cwd,
  live = false,
  embedded = false,
  onOpenFile,
  onOpenDiff,
}: {
  blocks: Block[];
  cwd?: string;
  live?: boolean;
  embedded?: boolean;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  return (
    <div className={`flex min-w-0 flex-col ${embedded ? "" : "px-4"}`}>
      {blocks.map((block) => (
        <SubagentRow
          key={block.id}
          block={block}
          cwd={cwd}
          live={live}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      ))}
    </div>
  );
}

/**
 * One delegated run's row, stateful about being opened. A run that died opens
 * itself, so the provider's reason is not buried behind a face that looks like
 * every other finished one. A click takes the row over from there and it stays
 * where the reader puts it. The same row serves inside a settled turn's trail,
 * where the run sits as one step of the work it was spawned from.
 */
function SubagentRow({
  block,
  cwd,
  live = false,
  onOpenFile,
  onOpenDiff,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? toolCallState(block) === "rejected";
  return (
    <SubagentPanel
      block={block}
      cwd={cwd}
      live={live}
      open={open}
      onToggle={() => setOverride(!open)}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
    />
  );
}

/**
 * The subagent tool returns launch instructions to the parent, not an answer:
 * "The subagent is working in the background (sessionID: …)". It is agent-only
 * prose and must not read as the run's report in the transcript.
 */
const SUBAGENT_BACKGROUND_START =
  /subagent is working in the background \(sessionID:/i;
const SUBAGENT_BACKGROUND_END =
  /you will receive a .*message when it goes idle/i;

function isSubagentBackgroundNotice(text: string): boolean {
  return (
    SUBAGENT_BACKGROUND_START.test(text) && SUBAGENT_BACKGROUND_END.test(text)
  );
}

/**
 * One delegated run: its name, what it is doing, and — once opened — the trail
 * it left, with the same tool rows, thinking and prose the main transcript
 * shows. While it runs the trail is a short window pinned to the newest step,
 * so a subagent doing hundreds of things cannot push the turn off the screen.
 */
function SubagentPanel({
  block,
  cwd,
  live = false,
  open,
  onToggle,
  onOpenFile,
  onOpenDiff,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  open: boolean;
  onToggle: () => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const { t } = useLocale();
  const name = subagentName(block, t);
  const brief = subagentBrief(block, t);
  const model = subagentModelName(block);
  const agentType = block.agentRun?.agentType?.trim();
  const state = toolCallState(block);
  const runStatus = block.agentRun?.status;
  // The run's own status leads: the spawn call settles the moment the agent
  // accepts the work, so the call's state alone stops the row too early.
  const active = runStatus ? runStatus === "running" : live && state === "pending";
  const steps = useMemo(
    () => block.agentRun?.steps ?? [],
    [block.agentRun?.steps],
  );
  // The run's trail as transcript blocks, so the panel groups it the way the
  // main transcript groups the agent's own work: what it said, then the calls
  // that line introduced, folding behind it once it moves on.
  const stepBlocks = useMemo(
    () => steps.map((step) => agentStepBlock(step, block.id)),
    [steps, block.id],
  );
  const status = subagentStatusLine(block, steps, t);
  const output = useToolDetail(block, open);
  const report = subagentReport(block, output.detail);
  const backgroundNotice =
    report && isSubagentBackgroundNotice(report) ? report : null;
  const failed = state === "rejected" || runStatus === "failed";
  const cancelled = runStatus === "cancelled";
  // Keep the trail mounted while the grid collapses, so closing the row
  // animates instead of unmounting the steps in one frame.
  const [bodyMounted, setBodyMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setBodyMounted(true);
      return;
    }
    const timer = setTimeout(() => setBodyMounted(false), PHASE_EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  // The name takes the room it needs and gives the rest back: a provider that
  // names a run with its whole brief must not push the row off the pane.
  const label = (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      {active ? (
        <Shimmer
          className="min-w-0 flex-1 truncate font-sans text-sm"
          duration={1.6}
        >
          {name}
        </Shimmer>
      ) : (
        <span
          className={`min-w-0 flex-1 truncate font-sans text-sm transition-colors duration-200 ${
            failed
              ? "text-red-400"
              : cancelled
                ? "text-amber-400/85"
                : "text-content/75 group-hover:text-content"
          }`}
        >
          {name}
        </span>
      )}
      {agentType || model || status || backgroundNotice ? (
        <span className="flex min-w-0 max-w-[55%] shrink-0 items-baseline gap-2 font-sans text-[12px] text-content/40">
          {agentType ? (
            <span className="truncate">{formatAgentType(agentType)}</span>
          ) : null}
          {model ? (
            <span
              className="truncate"
              title={`${t("model.row.model")}: ${model}`}
            >
              {model}
            </span>
          ) : null}
          {status ? (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 ${
                active ? "text-accent/80" : ""
              }`}
            >
              {status}
              {active ? (
                <span aria-hidden className="agent-run-dot" />
              ) : null}
            </span>
          ) : null}
          {backgroundNotice ? (
            <span
              title={backgroundNotice}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-accent/25 bg-accent/10 px-1.5 text-[10px] text-accent/80"
            >
              <span aria-hidden className="size-1 rounded-full bg-accent/70" />
              {t("transcript.subagent.background")}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );

  // A run that has not reported a step yet has nothing to open into. The row
  // still holds its place, so the chevron arriving does not move anything.
  if (steps.length === 0 && !report && !output.omitted) {
    return (
      <div
        aria-label={t("transcript.subagent.label", { name })}
        title={brief}
        className="-mx-1.5 flex min-w-0 items-center gap-2 px-1.5 py-1"
      >
        <SubagentMascot
          name={name}
          state={state}
          active={active}
          runStatus={runStatus}
        />
        {label}
        <span className="size-3.5 shrink-0" />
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
            ? t("transcript.work.hide", { name })
            : t("transcript.work.show", { name })
        }
        title={brief}
        onClick={onToggle}
        // An open row keeps the wash it lit up under the cursor, so the panel
        // below reads as hanging off it rather than off the transcript.
        className={`group -mx-1.5 flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors duration-200 hover:bg-content/8 ${
          open ? "bg-content/8" : ""
        }`}
      >
        <SubagentMascot
          name={name}
          state={state}
          active={active}
          runStatus={runStatus}
        />
        {label}
        <ChevronRight aria-hidden
          className={`size-3.5 shrink-0 text-content/35 transition-transform duration-200 group-hover:text-content/60 ${
            open ? "rotate-90" : ""
          }`}
          strokeWidth={1.75}
        />
      </button>
      <div className="zen-phase-body" data-open={open}>
        {bodyMounted ? (
          /*
           * No scroll window of its own. Each phase inside already keeps the
           * group the run is working in to a short pinned window; wrapping a
           * second window around them nests one 17.5rem scroller inside
           * another, and the inner one can never reach its own last row.
           */
          <div className="flex min-w-0 flex-col">
            {/*
             * The padding sits inside the clipped item: on the item itself it
             * would floor the collapsing grid track at 4px, so the exit could
             * never reach 0 and the unmount would pop.
             */}
            <div className="flex min-w-0 flex-col pb-1">
              <ActivityPhases
                blocks={stepBlocks}
                cwd={cwd}
                done={!active}
                padded={false}
                onOpenFile={onOpenFile}
                onOpenDiff={onOpenDiff}
              />
              {report && !backgroundNotice ? (
                <div className="zen-phase-step py-1">
                  {failed ? (
                    <pre className="min-w-0 whitespace-pre-wrap break-words font-mono text-[12px] leading-5 text-red-400/80">
                      {report}
                    </pre>
                  ) : (
                    <AgentMarkdown
                      text={report}
                      cwd={cwd}
                      onOpenFile={onOpenFile}
                    />
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The pixel mascot standing in for a subagent, hopping while it works. The
 * sprite is hashed off the agent's name, so the same reviewer keeps the same
 * face across a session and two agents in a row are told apart at a glance.
 */
function SubagentMascot({
  name,
  state,
  active = false,
  runStatus,
}: {
  name: string;
  state: ToolCallState;
  active?: boolean;
  runStatus?: "running" | "completed" | "failed" | "cancelled";
}) {
  const tone =
    state === "rejected" || runStatus === "failed"
      ? "text-red-400"
      : runStatus === "cancelled"
        ? "text-amber-400/85"
        : active
          ? "text-accent"
          : runStatus === "completed"
            ? "text-emerald-400/75"
            : state === "pending"
              ? "text-content/70"
              : "text-content/45";
  // The slot keeps the row's 14px icon width; the sprite sits a size smaller
  // inside it so it weighs the same as the line icons around it.
  return (
    <span className="flex size-3.5 shrink-0 items-center justify-center">
      <ProjectMascot
        project={name}
        active={active}
        className={`size-4 shrink-0 ${tone}`}
      />
    </span>
  );
}

/**
 * A mirrored step as the transcript block it stands for, so a subagent's trail
 * goes through the same rows — labels, file chips, diffs — as the main agent's.
 */
function agentStepBlock(step: AgentStep, parentId: string): Block {
  if (step.kind !== "tool") {
    return {
      id: step.id,
      role: step.kind === "reasoning" ? "reasoning" : "assistant",
      text: step.text,
    };
  }
  const block: Block = {
    id: step.id,
    role: "tool",
    text: step.text,
    tool: {
      callId: step.id,
      title: step.text,
      ...(step.toolKind ? { kind: step.toolKind } : {}),
      ...(step.status ? { status: step.status } : {}),
      ...(step.detail ? { detail: step.detail } : {}),
      ...(step.detailOmitted ? { detailOmitted: true } : {}),
      ...(step.preview ? { preview: step.preview } : {}),
    },
  };
  return ownStepBlock(block, parentId, step.id);
}

/** What a delegated run is up to: its newest step, or how much it got through. */
/**
 * A run is counted, never narrated. Echoing the call in flight put a second
 * scrolling command line on every row — the shimmer on the name already says
 * the agent is working, and the count says how far it has got.
 */
function subagentStatusLine(
  block: Block,
  steps: AgentStep[],
  t: Translate,
): string {
  if (toolCallState(block) === "rejected")
    return t("transcript.subagent_failed");
  const tools = steps.filter((step) => step.kind === "tool").length;
  if (tools === 0) return "";
  const count =
    tools === 1
      ? t("transcript.steps_one")
      : t("transcript.steps_other", { count: tools });
  // A step that failed inside a run that went on to finish still has to say so
  // here, or the row reads clean until someone opens the trail.
  const failed = steps.filter(
    (step) => step.kind === "tool" && isFailedStatus(step.status),
  ).length;
  if (!failed) return count;
  return `${count}, ${t("transcript.failed_one", { count: failed })}`;
}

/** Whether the line that titled a group has more in it than the header shows. */
export function ActivityPhaseIcon({
  kind,
  className = "",
}: {
  kind: ActivityPhaseKind;
  className?: string;
}) {
  const props = {
    "aria-hidden": true,
    className: `size-3.5 shrink-0 text-content/45 ${className}`,
    strokeWidth: 1.75,
  };
  if (kind === "edit") return <PenLine {...props} />;
  if (kind === "research") return <Search {...props} />;
  if (kind === "run") return <Terminal {...props} />;
  if (kind === "agent") return <Bot {...props} />;
  if (kind === "think") return null;
  if (kind === "other") return <Wrench {...props} />;
  return <Minus {...props} />;
}

/**
 * One step of the agent's work, whatever that step was: a tool call, a thought,
 * a paragraph. In a phase the rail draws the bullet, so the row drops its own
 * leading icon and leans on the rail instead.
 */
export function ActivityRow({
  block,
  cwd,
  live = false,
  onApproval,
  onOpenFile,
  onOpenDiff,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  if (isThinkingBlock(block)) {
    return (
      <ActivityThinkingRow
        block={block}
        cwd={cwd}
        expandable
        bare
        onOpenFile={onOpenFile}
      />
    );
  }
  if (block.interjection) {
    return <ActivityInterjectionRow block={block} />;
  }
  if (block.role === "system") {
    return <ActivityStatusRow block={block} />;
  }
  if (isProseBlock(block)) {
    return (
      <ActivityNoteRow
        block={block}
        cwd={cwd}
        bare
        expandable
        onOpenFile={onOpenFile}
      />
    );
  }
  // Only a settled turn routes a delegated run here; live turns pin the row
  // outside the trail. Either way it is the same row, so it still opens onto
  // the agent's own work.
  if (isSubagentBlock(block)) {
    return (
      <SubagentRow
        block={block}
        cwd={cwd}
        live={live}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    );
  }
  return (
    <ActivityToolRow
      block={block}
      cwd={cwd}
      live={live}
      bare
      onApproval={onApproval}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
    />
  );
}

/** A status row folded into the trail: one muted line, nothing to open. */
function ActivityStatusRow({ block }: { block: Block }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 py-1">
      <span
        title={block.text}
        className="min-w-0 flex-1 truncate font-sans text-sm text-content/50"
      >
        {block.text.trim()}
      </span>
    </div>
  );
}

/**
 * An interjection inside the work trail: one compact line naming where it came
 * from and what it said. It opens on a click, so folding the work never costs
 * you a note you wanted to read.
 */
function ActivityInterjectionRow({ block }: { block: Block }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const meta = block.interjection;
  if (!meta) return null;
  const chrome = interjectionChrome(meta, t);
  const summary = proseSummary(block.text);
  const label = (
    <span className="min-w-0 flex-1 truncate font-sans text-sm">
      <span className="text-content/55">{chrome.label}</span>
      {chrome.severityText ? (
        <span className={`text-[11px] ${chrome.severityClass}`}>
          {" "}
          {chrome.severityText}
        </span>
      ) : null}
      {summary ? (
        <span className="text-content/50 transition-colors duration-200 group-hover:text-content/75">
          {" · "}
          {summary}
        </span>
      ) : null}
    </span>
  );

  if (!block.text.trim()) {
    return (
      <div
        aria-label={t("transcript.interjection_note", { label: chrome.label })}
        className="flex min-w-0 items-center gap-1.5 py-1"
      >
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
            ? t("transcript.note_hide", { label: chrome.label })
            : `${chrome.label}: ${summary}`
        }
        onClick={() => setOpen((value) => !value)}
        className="group flex min-w-0 items-center gap-1.5 py-1 text-left"
      >
        {label}
      </button>
      {open ? (
        <div className="min-w-0 pb-2">
          <pre className={INTERJECTION_BODY}>{block.text}</pre>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The line that keeps a long think from reading as a stall. Opening the fold
 * around it does not open the thought itself — reasoning is only ever read on
 * purpose, one line until you ask for it.
 */
function ActivityThinkingRow({
  block,
  cwd,
  expandable = false,
  bare = false,
  onOpenFile,
}: {
  block: Block;
  cwd?: string;
  expandable?: boolean;
  bare?: boolean;
  onOpenFile?: (path: string) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const text = proseSummary(block.text) || t("transcript.thinking_plain");
  // In a group the rail is the bullet, so there is nothing to breathe while
  // reasoning streams in — the line itself does.
  const pulse = block.streaming ? "zen-thinking-pulse" : "";
  const icon = bare ? null : (
    <Minus aria-hidden
      className={`size-3.5 shrink-0 text-content/40 ${pulse}`}
      strokeWidth={1.75}
    />
  );
  const label = (
    <span
      className={`min-w-0 flex-1 truncate font-sans text-sm text-content/50 ${
        bare ? pulse : ""
      }`}
    >
      {text}
    </span>
  );

  if (!expandable) {
    return (
      <div
        aria-label={`${t("transcript.thinking_plain")}: ${text}`}
        className="flex min-w-0 items-center gap-1.5 py-1"
      >
        {icon}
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
            ? t("transcript.hide_thinking")
            : t("transcript.show_thinking", { text })
        }
        onClick={() => setOpen((value) => !value)}
        className="group flex min-w-0 items-center gap-1.5 py-1 text-left"
      >
        {icon}
        <span
          className={`min-w-0 flex-1 truncate font-sans text-sm text-content/50 transition-colors duration-200 group-hover:text-content/75 ${
            bare ? pulse : ""
          }`}
        >
          {/* Open, the body starts with the paragraph the summary came from. */}
          {open ? t("transcript.thinking_plain") : text}
        </span>
      </button>
      {open ? (
        <div className={`min-w-0 pb-2 ${bare ? "" : "pl-5"}`}>
          <AgentMarkdown
            className="agent-reasoning"
            text={block.text}
            cwd={cwd}
            onOpenFile={onOpenFile}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * A line the agent wrote mid-run, kept to one line. It opens on click, so
 * folding the work never costs you a paragraph you wanted to read.
 */
function ActivityNoteRow({
  block,
  cwd,
  bare = false,
  expandable = false,
  onOpenFile,
}: {
  block: Block;
  cwd?: string;
  bare?: boolean;
  expandable?: boolean;
  onOpenFile?: (path: string) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const text = proseSummary(block.text);
  const icon = bare ? null : (
    <Minus aria-hidden className="size-3.5 shrink-0 text-content/50" strokeWidth={1.75} />
  );

  if (!expandable) {
    return (
      <div
        aria-label={t("transcript.agent_said", { text })}
        className="flex min-w-0 items-center gap-1.5 py-1"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/70">
          {text}
        </span>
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
            ? t("transcript.hide_note")
            : t("transcript.agent_said", { text })
        }
        onClick={() => setOpen((value) => !value)}
        className="group flex min-w-0 items-center gap-1.5 py-1 text-left"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate font-sans text-sm text-content/70 transition-colors duration-200 group-hover:text-content">
          {text}
        </span>
      </button>
      {open ? (
        <div className="min-w-0 pb-2">
          <AgentMarkdown text={block.text} cwd={cwd} onOpenFile={onOpenFile} />
        </div>
      ) : null}
    </div>
  );
}

export function useElapsedFrom(
  startedAt: number | undefined,
  paused: boolean,
): number | null {
  const fallback = useRef<number | null>(null);
  const pausedMs = useRef(0);
  const pauseStarted = useRef<number | null>(null);
  const seenStartedAt = useRef(startedAt);

  if (seenStartedAt.current !== startedAt) {
    seenStartedAt.current = startedAt;
    fallback.current = null;
    pausedMs.current = 0;
    pauseStarted.current = paused ? Date.now() : null;
  }

  const origin = startedAt ?? (fallback.current ??= Date.now());
  const now = useNow(1000, !paused);

  useEffect(() => {
    if (paused) {
      if (pauseStarted.current == null) pauseStarted.current = Date.now();
      return;
    }
    if (pauseStarted.current != null) {
      pausedMs.current += Date.now() - pauseStarted.current;
      pauseStarted.current = null;
    }
  }, [startedAt, paused]);

  return Math.max(0, now - origin - pausedMs.current);
}

/** The label and severity chrome an interjection wears, wherever it sits. */
export function interjectionChrome(
  meta: InterjectionMeta,
  tr: Translate = enTranslate,
): {
  label: string;
  severityText?: string;
  severityClass: string;
} {
  const label =
    meta.customType === "advisor"
      ? tr("transcript.advisor")
      : meta.customType === "custom"
        ? tr("transcript.notice")
        : meta.customType;
  const severityText =
    meta.severity === "blocker"
      ? tr("transcript.blocker")
      : meta.severity === "concern"
        ? tr("transcript.concern")
        : meta.severity === "nit"
          ? tr("transcript.nit")
          : undefined;
  const severityClass =
    meta.severity === "blocker"
      ? "text-red-400"
      : meta.severity === "concern"
        ? "text-amber-400"
        : "text-content/55";
  return { label, severityText, severityClass };
}

/** The advisory body under an interjection, wherever the note is surfaced. */
export const INTERJECTION_BODY =
  "min-w-0 whitespace-pre-wrap break-words font-sans text-[12.5px] leading-5 text-content/70";
