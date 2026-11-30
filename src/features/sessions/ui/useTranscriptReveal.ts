import {
  useCallback,
  useEffect,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";

import type { Block } from "../model/session";
import {
  findRevealBlock,
  REVEAL_COMMAND_EVENT,
  type RevealCommandTarget,
} from "../model/revealCommand";
import { LAYER } from "../../../shared/lib/layers";
import { revealMeasuredTurn } from "./useMeasuredHistory";
import { transcriptWordRanges } from "../model/transcriptHighlights";
import type { TranscriptWindowHandle } from "./TranscriptWindow";

type Options = {
  virtual: boolean;
  scroller: RefObject<HTMLDivElement | null>;
  turns: RefObject<Block[][]>;
  windowRef: RefObject<TranscriptWindowHandle | null>;
  visibleTurnCount: RefObject<number>;
  prepareToPrepend: () => void;
  setVisibleTurnCount: Dispatch<SetStateAction<number>>;
  setOpenWork: Dispatch<SetStateAction<Record<string, boolean>>>;
  setSearchCurrent: (id: string | null) => void;
  setSearchQuery: (query: string) => void;
  rememberScroll: (el: HTMLElement) => void;
  onRevealReady?: (reveal: (blockId: string) => boolean) => void;
  onNavigateReady?: (
    navigate: (blockId: string | null, query?: string) => boolean,
  ) => void;
};

/** Flash a command row with a compositor-only opacity overlay. */
function flashCommandRow(row: HTMLElement) {
  const rect = row.getBoundingClientRect();
  const flash = document.createElement("div");
  flash.setAttribute("aria-hidden", "true");
  flash.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;border-radius:8px;background:rgba(61,220,151,.18);pointer-events:none;z-index:${LAYER.peek};`;
  document.body.appendChild(flash);
  const animation = flash.animate?.(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: 1_400, easing: "ease-out" },
  );
  if (!animation) {
    flash.remove();
    return;
  }
  animation.onfinish = () => flash.remove();
}

/**
 * Finds a turn by block id, opens its folded work and scrolls the row or the
 * current search match into view. Also serves the commands panel's reveal
 * event, which targets a command row rather than a transcript block.
 */
export function useTranscriptReveal({
  virtual,
  scroller,
  turns,
  windowRef,
  visibleTurnCount,
  prepareToPrepend,
  setVisibleTurnCount,
  setOpenWork,
  setSearchCurrent,
  setSearchQuery,
  rememberScroll,
  onRevealReady,
  onNavigateReady,
}: Options) {
  const revealBlock = useCallback(
    (blockId: string): boolean => {
      const all = turns.current;
      const index = all.findIndex((turn) =>
        turn.some((block) => block.id === blockId),
      );
      if (index < 0) return false;
      if (virtual) {
        // The virtual window mounts the turn as it scrolls to it.
        windowRef.current?.scrollToIndex(index, "start");
        return true;
      }
      const needed = all.length - index;
      if (needed > visibleTurnCount.current) {
        prepareToPrepend();
        // Synchronous. The caller finds the turn in the DOM after this call.
        flushSync(() => setVisibleTurnCount(needed));
      }
      const row = scroller.current?.querySelector<HTMLElement>(
        `[data-transcript-turn="${CSS.escape(all[index][0].id)}"]`,
      );
      if (row) revealMeasuredTurn(row);
      return true;
    },
    [
      prepareToPrepend,
      scroller,
      setVisibleTurnCount,
      turns,
      virtual,
      visibleTurnCount,
      windowRef,
    ],
  );

  useEffect(() => {
    onRevealReady?.(revealBlock);
  }, [onRevealReady, revealBlock]);

  const navigateToBlock = useCallback(
    (blockId: string | null, query = ""): boolean => {
      if (!blockId) {
        setSearchCurrent(null);
        setSearchQuery("");
        return true;
      }
      const turn = turns.current.find((item) =>
        item.some((block) => block.id === blockId),
      );
      if (!turn || !revealBlock(blockId)) return false;
      const turnId = turn[0].id;
      // A result inside folded work needs its row rendered before measuring it.
      flushSync(() => {
        setOpenWork((current) =>
          current[turnId] ? current : { ...current, [turnId]: true },
        );
        setSearchCurrent(blockId);
        setSearchQuery(query);
      });
      const el = scroller.current;
      if (!el) return false;
      el.dispatchEvent(new WheelEvent("wheel", { deltaY: -1 }));
      const align = () => {
        const target =
          el.querySelector<HTMLElement>(
            '[data-transcript-search-current="true"]',
          ) ??
          el.querySelector<HTMLElement>(
            `[data-transcript-turn="${CSS.escape(turnId)}"]`,
          );
        if (!target) return;
        revealMeasuredTurn(target);
        const wordRect = query
          ? transcriptWordRanges(el, query).current?.getBoundingClientRect?.()
          : null;
        const targetTop =
          wordRect && wordRect.height > 0
            ? wordRect.top
            : target.getBoundingClientRect().top;
        const delta = targetTop - el.getBoundingClientRect().top - 42;
        if (Math.abs(delta) > 2) {
          el.scrollTop += delta;
          rememberScroll(el);
        }
      };
      align();
      requestAnimationFrame(align);
      return true;
    },
    [
      rememberScroll,
      revealBlock,
      scroller,
      setOpenWork,
      setSearchCurrent,
      setSearchQuery,
      turns,
    ],
  );

  useEffect(() => {
    onNavigateReady?.(navigateToBlock);
  }, [navigateToBlock, onNavigateReady]);

  // The commands panel, in the pane beside this one, asks for the row of a
  // command it shows. Match by provider call id first, then by the command
  // text, and reuse the same navigation the transcript search uses.
  useEffect(() => {
    const reveal = (event: Event) => {
      const target = (event as CustomEvent<RevealCommandTarget>).detail;
      if (!target) return;
      const all = turns.current;
      const blockId = findRevealBlock(all.flat(), target);
      if (!blockId) return;
      const turnId =
        all.find((turn) => turn.some((block) => block.id === blockId))?.[0]
          ?.id ?? "";
      navigateToBlock(blockId);
      // navigateToBlock lands on the turn and opens its folded work; the
      // command row itself is mounted a frame later, so aim at it after that.
      const settle = () => {
        const el = scroller.current;
        if (!el) return;
        const row =
          el.querySelector<HTMLElement>(
            `[data-block-id="${CSS.escape(blockId)}"]`,
          ) ??
          el.querySelector<HTMLElement>(
            `[data-transcript-turn="${CSS.escape(turnId)}"]`,
          );
        if (!row) return;
        const delta =
          row.getBoundingClientRect().top -
          el.getBoundingClientRect().top -
          el.clientHeight / 2 +
          row.getBoundingClientRect().height / 2;
        if (Math.abs(delta) > 2) {
          el.scrollTop += delta;
          rememberScroll(el);
        }
        flashCommandRow(row);
      };
      requestAnimationFrame(() => requestAnimationFrame(settle));
    };
    window.addEventListener(REVEAL_COMMAND_EVENT, reveal);
    return () => window.removeEventListener(REVEAL_COMMAND_EVENT, reveal);
  }, [navigateToBlock, rememberScroll, scroller, turns]);

  return { revealBlock, navigateToBlock };
}
