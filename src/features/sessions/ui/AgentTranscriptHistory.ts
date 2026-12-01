import {
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import type { Block } from "../model/session";
import type { TranscriptWindowHandle } from "./TranscriptWindow";
import { useMeasuredHistory } from "./useMeasuredHistory";
import { useTranscriptHistory } from "./useTranscriptHistory";
import { useTranscriptReveal } from "./useTranscriptReveal";
import { useVirtualTurnSelection } from "./useVirtualTurnSelection";
import { useWindowStartMargin } from "./useWindowStartMargin";

type Options = {
  visibleTurnCount: number;
  setVisibleTurnCount: Dispatch<SetStateAction<number>>;
  visible: boolean;
  bottomAligned: boolean;
  initialTurns: number;
  pageSize: number;
  hasEarlier: boolean;
  loadEarlierOnScroll: boolean;
  onLoadEarlier?: (beforePrepend: () => void) => Promise<void>;
  turns: Block[][];
  turnsRef: RefObject<Block[][]>;
  virtual: boolean;
  scroller: RefObject<HTMLDivElement | null>;
  scrollerEl: HTMLDivElement | null;
  stickToBottom: RefObject<boolean>;
  pinTranscript: (element: HTMLElement | null) => void;
  rememberScroll: (element: HTMLElement) => void;
  distanceFromBottom: RefObject<number>;
  searchQuery: string;
  trimHistoryRef: RefObject<() => void>;
  windowRef: RefObject<TranscriptWindowHandle | null>;
  setOpenWork: Dispatch<SetStateAction<Record<string, boolean>>>;
  setSearchCurrent: (id: string | null) => void;
  setSearchQuery: (query: string) => void;
  onRevealReady?: (reveal: (blockId: string) => boolean) => void;
  onNavigateReady?: (
    navigate: (blockId: string | null, query?: string) => boolean,
  ) => void;
};

/**
 * The history window, its measured path and the virtual window's reveal
 * contract. The hook order mirrors the order these concerns owned in the
 * transcript, because their layout effects settle against each other.
 */
export function useAgentTranscriptHistory({
  visibleTurnCount,
  setVisibleTurnCount,
  visible,
  bottomAligned,
  initialTurns,
  pageSize,
  hasEarlier,
  loadEarlierOnScroll,
  onLoadEarlier,
  turns,
  turnsRef,
  virtual,
  scroller,
  scrollerEl,
  stickToBottom,
  pinTranscript,
  rememberScroll,
  distanceFromBottom,
  searchQuery,
  trimHistoryRef,
  windowRef,
  setOpenWork,
  setSearchCurrent,
  setSearchQuery,
  onRevealReady,
  onNavigateReady,
}: Options) {
  const history = useTranscriptHistory({
    visibleTurnCount,
    setVisibleTurnCount,
    visible,
    bottomAligned,
    initialTurns,
    pageSize,
    hasEarlier,
    loadEarlierOnScroll,
    onLoadEarlier,
    turnCount: turns.length,
    turnsRef,
    virtual,
    scroller,
    scrollerEl,
    stickToBottom,
    pinTranscript,
    rememberScroll,
    distanceFromBottom,
    searchQuery,
    trimHistoryRef,
  });
  const selectedTurns = useVirtualTurnSelection({
    virtual,
    scroller,
    turns: turnsRef,
  });
  const hasOpened = useRef(visible);
  hasOpened.current ||= visible;
  useMeasuredHistory(scrollerEl, visible, turns, !!searchQuery, !virtual);
  const startMargin = useWindowStartMargin({
    virtual,
    scroller: scrollerEl,
    visible,
    bottomAligned,
    turnCount: turns.length,
    loadingEarlier: history.loadingEarlier,
    loadEarlierError: history.loadEarlierError,
  });
  useTranscriptReveal({
    virtual,
    scroller,
    turns: turnsRef,
    windowRef,
    visibleTurnCount: history.visibleTurnCountRef,
    prepareToPrepend: history.prepareToPrepend,
    setVisibleTurnCount,
    setOpenWork,
    setSearchCurrent,
    setSearchQuery,
    rememberScroll,
    onRevealReady,
    onNavigateReady,
  });

  return { ...history, selectedTurns, hasOpened, startMargin };
}
