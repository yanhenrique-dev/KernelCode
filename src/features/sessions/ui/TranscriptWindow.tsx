import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { Virtualizer, type VirtualizerHandle } from "virtua";
import type { Block } from "../model/session";
import {
  readTranscriptWindowCache,
  writeTranscriptWindowCache,
} from "./transcriptWindowCache";

export type TranscriptScrollAlign = "start" | "end" | "auto";

export type TranscriptWindowHandle = {
  /** Brings an absolute turn index into view, mounting it on the way. */
  scrollToIndex: (index: number, align?: TranscriptScrollAlign) => void;
};

type Props = {
  /** Grouped turns, oldest first. */
  turns: Block[][];
  /** First turn the measured path renders. Ignored by the virtual path. */
  firstIndex: number;
  scroller: HTMLElement | null;
  /**
   * Mount only the turns near the viewport. Off by default: the measured
   * path is the historical behavior.
   */
  virtual: boolean;
  /**
   * True while a page is prepended. virtua then keeps the reader's position
   * measured from the end of the list.
   */
  shift?: boolean;
  /** Height of the content above the window inside the scroller. */
  startMargin?: number;
  /** Indexes that must stay mounted even outside the viewport. */
  keepMounted?: readonly number[];
  /** Estimated height for turns that have never been measured. */
  estimatedTurnHeight?: number;
  /**
   * Stable key for the measurement cache. Virtua restores measured sizes
   * when the window remounts, but only when the item count still matches.
   */
  cacheKey?: string;
  children: (turn: Block[], absoluteIndex: number) => ReactElement;
};

/**
 * Offset of the virtualizer inside the scroll container, in content pixels.
 * Measuring the window itself includes the flex gap, margins and wrappers
 * that a sum of the preceding children would miss.
 */
export function measureWindowStart(
  scroller: HTMLElement,
  windowed: HTMLElement,
): number {
  const offset =
    windowed.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top +
    scroller.scrollTop;
  return Math.max(0, Math.round(offset));
}

function TurnRow({
  style,
  children,
  ref,
}: {
  style?: CSSProperties;
  index?: number;
  children?: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div ref={ref} style={style} className="pb-1">
      {children}
    </div>
  );
}

/**
 * Renders the history window.
 *
 * The measured path keeps the historical behavior: the transcript component
 * decides how many turns exist and this renders that slice. The virtual path
 * lets virtua decide which turns are mounted.
 */
export const TranscriptWindow = forwardRef<TranscriptWindowHandle, Props>(
  function TranscriptWindow(
    {
      turns,
      firstIndex,
      scroller,
      virtual,
      shift = false,
      startMargin = 0,
      keepMounted,
      estimatedTurnHeight = 320,
      cacheKey,
      children,
    },
    ref,
  ) {
    const handle = useRef<VirtualizerHandle>(null);
    // The item component must stay stable or virtua remeasures every row.
    const Item = useMemo(() => TurnRow, []);
    // Virtua only reads the snapshot when the virtualizer mounts. Guarding by
    // item count keeps a cache from a shorter page out of a longer history.
    const restoredCache = useMemo(
      () =>
        virtual && scroller
          ? readTranscriptWindowCache(cacheKey, turns.length)
          : undefined,
      [virtual, scroller, cacheKey, turns.length],
    );
    // virtua attaches its driver once, on mount, so the ref must be populated
    // before the component mounts. The window renders only once the scroller
    // exists for that reason.
    const scrollRef = useRef<HTMLElement | null>(null);
    scrollRef.current = scroller;
    useImperativeHandle(
      ref,
      () => ({
        scrollToIndex: (index, align = "auto") => {
          handle.current?.scrollToIndex(index, {
            align: align === "auto" ? undefined : align,
          });
        },
      }),
      [],
    );

    if (!virtual)
      return (
        <>
          {turns
            .slice(firstIndex)
            .map((turn, index) => children(turn, firstIndex + index))}
        </>
      );
    if (!scroller) return null;

    return (
      <div data-transcript-window>
        <Virtualizer
          ref={handle}
          data={turns}
          scrollRef={scrollRef}
          startMargin={startMargin}
          itemSize={estimatedTurnHeight}
          keepMounted={keepMounted}
          shift={shift}
          cache={restoredCache}
          item={Item}
          onScrollEnd={() => {
            const snapshot = handle.current?.cache;
            if (!snapshot) return;
            writeTranscriptWindowCache(cacheKey, turns.length, snapshot);
          }}
        >
          {children}
        </Virtualizer>
      </div>
    );
  },
);

/**
 * Reads the windowing mode. Production and development default to the virtual
 * window; the test environment keeps the measured path so unit tests do not
 * need a layout engine. `localStorage["kernelcode.transcriptVirtualizer"]`
 * still forces either mode: `"0"` rolls back to the measured window.
 */
export function transcriptVirtualizationEnabled(): boolean {
  try {
    const stored = localStorage.getItem("kernelcode.transcriptVirtualizer");
    if (stored === "1") return true;
    if (stored === "0") return false;
  } catch {
    // Storage can be unavailable in restricted contexts; use the default.
  }
  return import.meta.env.MODE !== "test";
}
