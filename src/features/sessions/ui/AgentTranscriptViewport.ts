import {
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { useTranscriptSelection } from "../hooks/useTranscriptSelection";
import type { Block } from "../model/session";
import type { TranscriptSelection } from "../model/transcriptSelection";
import { useTranscriptScrollEngine } from "./useTranscriptScrollEngine";
import { useTranscriptSearch } from "./useTranscriptSearch";

type Options = {
  visible: boolean;
  bottomAligned: boolean;
  blocks: Block[];
  busy?: boolean;
  lastUserId?: string;
  onJumpToBottomChange?: (show: boolean) => void;
  onJumpToBottomReady?: (jump: () => void) => void;
  onScrollerChange?: (element: HTMLDivElement | null) => void;
  scheduleHistoryTrim: () => void;
  cancelHistoryTrim: () => void;
  refreshChatMotion: RefObject<(() => void) | null>;
  wasVisible: RefObject<boolean>;
  transcriptLayout: string;
  promptAnchor: boolean;
  anchorTurn: boolean;
  setAnchorTurn: Dispatch<SetStateAction<boolean>>;
  managed: boolean;
  visibleTurnCount: number;
  openWork: Record<string, boolean>;
  parked: boolean;
  selectable: boolean;
};

/**
 * Scroll ownership, search selection and the reader's place in a pooled
 * transcript. The park reset and the anchor hand-off are render-time
 * bookkeeping here; the effects belong to the hooks they wrap.
 */
export function useAgentTranscriptViewport({
  visible,
  bottomAligned,
  blocks,
  busy,
  lastUserId,
  onJumpToBottomChange,
  onJumpToBottomReady,
  onScrollerChange,
  scheduleHistoryTrim,
  cancelHistoryTrim,
  refreshChatMotion,
  wasVisible,
  transcriptLayout,
  promptAnchor,
  anchorTurn,
  setAnchorTurn,
  managed,
  visibleTurnCount,
  openWork,
  parked,
  selectable,
}: Options): ReturnType<typeof useTranscriptScrollEngine> & {
  searchCurrent: string | null;
  setSearchCurrent: (id: string | null) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  selection: TranscriptSelection | null;
  dismissSelection: () => void;
} {
  const scroll = useTranscriptScrollEngine({
    visible,
    bottomAligned,
    blocks,
    busy,
    lastUserId,
    onJumpToBottomChange,
    onJumpToBottomReady,
    onScrollerChange,
    scheduleHistoryTrim,
    cancelHistoryTrim,
    refreshChatMotion,
    wasVisible,
    transcriptLayout,
    promptAnchor,
    anchorTurn,
    managed,
  });

  const { searchCurrent, setSearchCurrent, searchQuery, setSearchQuery } =
    useTranscriptSearch({
      scroller: scroll.scroller,
      visible,
      visibleTurnCount,
      openWork,
    });

  // Hidden pooled transcripts are detached, which drops their scroll offset.
  const wasParked = useRef(parked);
  if (wasParked.current !== parked) {
    wasParked.current = parked;
    if (parked) {
      scroll.restoreScroll.current = true;
      setSearchCurrent(null);
      setSearchQuery("");
    }
  }

  const { selection, dismissSelection } = useTranscriptSelection(
    scroll.scrollerEl,
    selectable,
  );

  const seenUserId = useRef(lastUserId);
  if (lastUserId !== seenUserId.current) {
    seenUserId.current = lastUserId;
    if (lastUserId && !anchorTurn) setAnchorTurn(true);
  }

  return {
    ...scroll,
    searchCurrent,
    setSearchCurrent,
    searchQuery,
    setSearchQuery,
    selection,
    dismissSelection,
  };
}
