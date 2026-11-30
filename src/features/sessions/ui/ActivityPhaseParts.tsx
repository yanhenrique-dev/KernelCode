import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { GeneratedImage } from "./GeneratedImage";
import { PlanPreview } from "./PlanPreview";
import { TaskListPreview } from "./TaskListPreview";
import { TranscriptVisibility } from "./transcriptVisibility";
import { legacyTaskListFromText } from "../model/taskList";
import { nestedScrollAbsorbsWheel } from "../model/transcriptActivity";
import type { Block } from "../model/session";

const STEP_ENTRANCE_MS = 480;
const STEP_ENTRANCE_MIN_MS = 160;
const STEP_QUEUE_CALM_MS = 960;
const STEP_QUEUE_MS = 2000;
/** How long after its tab returns a group's arriving steps count as history. */
export function useLivePhaseScroll(
  el: HTMLDivElement | null,
  enabled: boolean,
  steps: Block[],
) {
  const stickToBottom = useRef(true);
  const lastScrollTop = useRef(0);
  const wasEnabled = useRef(false);

  const pin = useCallback(() => {
    if (!el) return;
    stickToBottom.current = followsAfterScroll(
      el,
      lastScrollTop.current,
      stickToBottom.current,
    );
    if (stickToBottom.current) el.scrollTop = el.scrollHeight;
    lastScrollTop.current = el.scrollTop;
    markScrollEdges(el);
  }, [el]);

  useLayoutEffect(() => {
    if (!enabled) {
      wasEnabled.current = false;
      return;
    }
    if (!wasEnabled.current) {
      stickToBottom.current = true;
      lastScrollTop.current = el?.scrollTop ?? 0;
      wasEnabled.current = true;
    }
    pin();
  }, [el, enabled, pin, steps]);

  useEffect(() => {
    if (!el || !enabled) return;

    const onScroll = () => {
      stickToBottom.current = followsAfterScroll(
        el,
        lastScrollTop.current,
        stickToBottom.current,
      );
      lastScrollTop.current = el.scrollTop;
      markScrollEdges(el);
    };
    const onWheel = (e: WheelEvent) => {
      if (!nestedScrollAbsorbsWheel(el, e.deltaY)) return;
      if (e.deltaY < 0) stickToBottom.current = false;
      e.stopPropagation();
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    const inner = el.firstElementChild;
    const observer = new ResizeObserver(pin);
    if (inner) observer.observe(inner);
    pin();
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      observer.disconnect();
    };
  }, [el, enabled, pin]);
}

/** Flags the edges with more to scroll to, so only those fade. */
export function markScrollEdges(el: HTMLElement) {
  const below = el.scrollHeight - el.clientHeight - el.scrollTop;
  el.dataset.fadeTop = String(el.scrollTop > 1);
  el.dataset.fadeBottom = String(below > 1);
}

export function ActivityArticleBlock({ block }: { block: Block }) {
  if (block.role === "image") {
    return block.image ? <GeneratedImage image={block.image} /> : null;
  }
  if (block.role === "tasks") {
    if (!block.taskList?.items.length) return null;
    return (
      <div data-task-list-block={block.id} className="py-1">
        <TaskListPreview
          items={block.taskList.items}
          explanation={block.taskList.explanation}
        />
      </div>
    );
  }
  if (block.role !== "plan" || block.orchestration) return null;
  const legacyTasks = legacyTaskListFromText(block.text);
  if (legacyTasks) {
    return (
      <div data-task-list-block={block.id} className="py-1">
        <TaskListPreview items={legacyTasks} />
      </div>
    );
  }
  return (
    <div className="py-1">
      <PlanPreview
        text={block.text}
        streaming={block.streaming}
        plan={block.plan}
      />
    </div>
  );
}
type StepTurn = { wait: number; pace: number };

/**
 * A group's queue of arriving steps: how long each one waits for the step
 * before it to finish, and how long its own entrance then takes. A step keeps
 * the turn it was first given however often the group renders.
 */
export function useStepQueue() {
  const queue = useRef({ next: 0, turns: new Map<Block["id"], StepTurn>() });

  return (id: Block["id"]) => {
    const { turns } = queue.current;
    let turn = turns.get(id);
    if (!turn) {
      const now = performance.now();
      const start = Math.max(now, queue.current.next);
      const wait = start - now;
      const backlog =
        (STEP_QUEUE_MS - wait) / (STEP_QUEUE_MS - STEP_QUEUE_CALM_MS);
      const pace = Math.max(
        STEP_ENTRANCE_MIN_MS,
        STEP_ENTRANCE_MS * Math.min(1, backlog),
      );
      queue.current.next = start + pace;
      turn = { wait, pace };
      turns.set(id, turn);
    }
    return turn;
  };
}

/**
 * One step on a phase's rail. A step that lands while you watch makes room
 * first — what is below glides down, the rail runs into the gap and branches
 * off — and only then does the row fade in. One that lands behind others
 * stays out of the layout until its turn. The grid and clipping that does
 * that come off once the row has settled, so nothing inside stays clipped.
 */
export function PhaseStep({
  live,
  turn: arrival,
  children,
}: {
  live: boolean;
  /** Set only on the render a step arrives in; later renders drop it. */
  turn?: StepTurn;
  children: ReactNode;
}) {
  const [turn] = useState(arrival);
  const [stage, setStage] = useState<"waiting" | "entering" | "settled">(() =>
    !turn ? "settled" : turn.wait > 0 ? "waiting" : "entering",
  );

  useEffect(() => {
    if (stage !== "waiting" || !turn) return;
    const timer = window.setTimeout(() => setStage("entering"), turn.wait);
    return () => window.clearTimeout(timer);
  }, [stage, turn]);

  // A hidden tab's animations stop where they are and start over when it
  // shows again, so an entrance cut short by leaving would play again on
  // return. Leaving finishes it instead.
  const visible = useContext(TranscriptVisibility);
  useLayoutEffect(() => {
    if (!visible && stage !== "settled") setStage("settled");
  }, [visible, stage]);

  return (
    <div
      className="zen-phase-step"
      style={
        turn
          ? ({ "--step-ms": `${Math.round(turn.pace)}ms` } as CSSProperties)
          : undefined
      }
      data-live={live || undefined}
      data-waiting={stage === "waiting" || undefined}
      data-entering={stage === "entering" || undefined}
      onAnimationEnd={(e) => {
        // The row's own fade is the last beat; nested rails bubble theirs.
        if (
          e.animationName === "zen-step-in" &&
          (e.target as Element).parentElement === e.currentTarget
        ) {
          setStage("settled");
        }
      }}
    >
      {children}
    </div>
  );
}

/** A reasoning headline keeps its expanded body when it has a blank line or
 * several paragraphs; a single-line headline has nothing more to reveal. */
export function headlineHasMore(block?: Block): boolean {
  if (!block) return false;
  return block.role === "reasoning" || /\n\s*\n/.test(block.text.trim());
}

/** What the group was for, at a glance: look, change, run, think. */
export function followsAfterScroll(
  el: HTMLElement,
  previousTop: number,
  following: boolean,
): boolean {
  const movement = el.scrollTop - previousTop;
  if (movement === 0 || scrollClampedToBottom(el, previousTop))
    return following;
  // A small downward reversal while reading inside the bottom margin must
  // not restart following. Resume only when the reader reaches the end.
  return movement > 0 && el.scrollHeight - el.scrollTop - el.clientHeight <= 1;
}

export function scrollClampedToBottom(
  el: HTMLElement,
  previousTop: number,
): boolean {
  const bottom = Math.max(0, el.scrollHeight - el.clientHeight);
  return previousTop > bottom && Math.abs(el.scrollTop - bottom) < 1;
}
