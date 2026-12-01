import {
  memo,
  useCallback,
  useRef,
  useState,
} from "react";
import { ToolDetailSession } from "./useToolDetail";
import {
  transcriptVirtualizationEnabled,
  type TranscriptWindowHandle,
} from "./TranscriptWindow";
import { useReplyReflowAnchor } from "./useReplyReflowAnchor";
import type { AgentTranscriptProps } from "./AgentTranscriptProps";
import { TranscriptPacing, TranscriptVisibility } from "./transcriptVisibility";
import { useTranscriptLayout } from "../hooks/useTranscriptLayout";
import { useReplyAnnouncement } from "./useReplyAnnouncement";
import { FIRST_PAINT_TURNS } from "./useTranscriptHistory";
import { useTranscriptAnchor } from "../hooks/useTranscriptAnchor";
import { useBottomChatMotion } from "../hooks/useBottomChatMotion";
import { lastUserBlockId } from "../model/transcriptTurns";
import { useLocale } from "../../../shared/lib/locale";
import { useTurnScrollAnchor } from "./TranscriptActivity";
import type { TranscriptTurnView } from "./TranscriptTurn";
import { useAgentTranscriptBlocks, useUserTurnCounter } from "./AgentTranscriptBlocks";
import { useAgentTranscriptTrim } from "./AgentTranscriptTrim";
import { useAgentTranscriptViewport } from "./AgentTranscriptViewport";
import { useAgentTranscriptTurns } from "./AgentTranscriptTurns";
import { useAgentTranscriptHistory } from "./AgentTranscriptHistory";
import { transcriptStatus } from "./AgentTranscriptStatus";
import { AgentTranscriptView } from "./AgentTranscriptView";

export { MonoActivityTrail } from "./TranscriptActivity";

const INITIAL_TURNS = 20;
const TURN_PAGE_SIZE = 20;

function AgentTranscriptComponent(props: AgentTranscriptProps) {
  const {
    blocks: sourceBlocks,
    historicalBlockIds,
    initialTurns = INITIAL_TURNS,
    pageSize = TURN_PAGE_SIZE,
    hasEarlier = false,
    loadEarlierOnScroll = false,
    onLoadEarlier,
    onReturnToLatest,
    busy,
    agentName,
    agentMascot,
    bottomAligned = false,
    inlineWork = false,
    messageDeliveries,
    harness,
    model,
    pendingQuestion = false,
    onAddToChat,
    onSaveSelectionNote,
    onJumpToBottomChange,
    onJumpToBottomReady,
    onRevealReady,
    onNavigateReady,

    visible = true,
    parked = false,
    onScrollerChange,
    managed = false,
    sessionId,
    virtualize,
  } = props;
  const { t } = useLocale();
  const isMonoChat = !!agentMascot;
  const { blocks, editableUserBlockId, seenBlocks } = useAgentTranscriptBlocks({
    sourceBlocks,
    harness,
    isMonoChat,
  });
  const [visibleTurnCount, setVisibleTurnCount] = useState(
    bottomAligned ? initialTurns : Math.min(FIRST_PAINT_TURNS, initialTurns),
  );
  const [virtual] = useState(
    () => virtualize ?? transcriptVirtualizationEnabled(),
  );
  const windowRef = useRef<TranscriptWindowHandle>(null);
  // Turns whose folded work the reader has opened, by turn id.
  const [openWork, setOpenWork] = useState<Record<string, boolean>>({});

  const refreshChatMotion = useRef<(() => void) | null>(null);
  const wasVisible = useRef(false);
  const { trimHistoryRef, scheduleHistoryTrim, cancelHistoryTrim } =
    useAgentTranscriptTrim();

  // Keep prompt spacing for this transcript's lifetime, including while it
  // is parked in the pool. A cold historical mount uses its natural height.
  const [anchorTurn, setAnchorTurn] = useState(!!busy);
  const transcriptLayout = useTranscriptLayout();
  const promptAnchor = useTranscriptAnchor() && !bottomAligned;
  const lastUserId = lastUserBlockId(blocks, managed);
  const userTurnCounter = useUserTurnCounter(blocks, managed);
  const viewport = useAgentTranscriptViewport({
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
    selectable:
      onAddToChat !== undefined || onSaveSelectionNote !== undefined,
  });
  const toggleWork = useCallback((turnId: string, currentlyOpen: boolean) => {
    setOpenWork((open) => ({ ...open, [turnId]: !currentlyOpen }));
  }, []);
  const status = transcriptStatus({
    blocks,
    pendingQuestion,
    harness,
    model,
  });

  useTurnScrollAnchor(
    viewport.scrollerEl,
    visible,
    viewport.stickToBottom,
    viewport.rememberScroll,
  );
  useReplyReflowAnchor(
    viewport.scrollerEl,
    visible,
    viewport.stickToBottom,
    viewport.rememberScroll,
    viewport.scrollAdjustments,
  );

  const { turnCache, undeliveredMessageIds, turns, turnsRef, activeTurnIndex } =
    useAgentTranscriptTurns({
      blocks,
      managed,
      inlineWork,
      messageDeliveries,
    });
  const history = useAgentTranscriptHistory({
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
    scroller: viewport.scroller,
    scrollerEl: viewport.scrollerEl,
    stickToBottom: viewport.stickToBottom,
    pinTranscript: viewport.pinTranscript,
    rememberScroll: viewport.rememberScroll,
    distanceFromBottom: viewport.distanceFromBottom,
    searchQuery: viewport.searchQuery,
    trimHistoryRef,
    windowRef,
    setOpenWork,
    setSearchCurrent: viewport.setSearchCurrent,
    setSearchQuery: viewport.setSearchQuery,
    onRevealReady,
    onNavigateReady,
  });

  refreshChatMotion.current = useBottomChatMotion(
    viewport.scrollerEl,
    visible,
    viewport.stickToBottom,
    blocks,
    bottomAligned && !!busy && userTurnCounter.count === 1,
    !!busy,
    historicalBlockIds,
    bottomAligned,
    viewport.wheelHold,
    bottomAligned,
    viewport.rememberScroll,
  );

  const announcement = useReplyAnnouncement({
    busy,
    modelName: status.currentModelName,
    agentName,
  });

  const turnView: TranscriptTurnView = {
    props,
    t,
    turns,
    blocks,
    activeTurnIndex,
    turnCache,
    undeliveredMessageIds,
    openWork,
    toggleWork,
    visible,
    preparingHandoff: status.preparingHandoff,
    currentModelName: status.currentModelName,
    waitingForApproval: status.waitingForApproval,
    transcriptLayout,
    isMonoChat,
    seenBlocks,
    wasVisible,
    searchCurrent: viewport.searchCurrent,
    editableUserBlockId,
    anchorTurn,
    promptAnchor,
  };

  return (
    <AgentTranscriptView
      bottomAligned={bottomAligned}
      busy={!!busy}
      virtual={virtual}
      label={t("transcript.log.label")}
      announcement={announcement}
      scrollerRef={viewport.setScroller}
      onBackToLatest={
        onReturnToLatest
          ? () => {
              history.resetHistory();
              viewport.setSearchCurrent(null);
              viewport.setSearchQuery("");
              onReturnToLatest();
            }
          : undefined
      }
      loadEarlierOnScroll={loadEarlierOnScroll}
      loadingEarlier={history.loadingEarlier}
      loadEarlierError={history.loadEarlierError}
      showEarlier={
        !virtual &&
        !loadEarlierOnScroll &&
        (history.firstVisibleTurn > 0 || hasEarlier)
      }
      onLoadEarlier={() => void history.loadEarlier()}
      turnList={{
        opened: history.hasOpened.current,
        virtual,
        turns,
        firstVisibleTurn: history.firstVisibleTurn,
        scroller: viewport.scrollerEl,
        startMargin: history.startMargin,
        prepending: history.prepending,
        selectedTurns: history.selectedTurns,
        sessionId,
        turnView,
        windowRef,
      }}
      onAddToChat={onAddToChat}
      onSaveSelectionNote={onSaveSelectionNote}
      selection={viewport.selection}
      onDismissSelection={viewport.dismissSelection}
    />
  );
}

// Keep hidden panes' local state, and catch up with current props on activation.
export const AgentTranscript = memo(
  function VisibleTranscript(props: AgentTranscriptProps) {
    return (
      <TranscriptVisibility.Provider value={props.visible ?? true}>
        <TranscriptPacing.Provider value={!props.bottomAligned}>
          <ToolDetailSession.Provider value={props.sessionId}>
            <AgentTranscriptComponent {...props} />
          </ToolDetailSession.Provider>
        </TranscriptPacing.Provider>
      </TranscriptVisibility.Provider>
    );
  },
  (previous, next) => {
    if (
      previous.visible === false &&
      next.visible === false &&
      previous.parked === next.parked
    )
      return true;
    const keys = Object.keys(next) as (keyof AgentTranscriptProps)[];
    return (
      keys.length === Object.keys(previous).length &&
      keys.every((key) => Object.is(previous[key], next[key]))
    );
  },
);

/**
 * The line a turn's work folds behind: the agent's mark, and the clock —
 * ticking while the agent works, how long it took once it is done. Everything
 * the fold holds stays one click away, so the settled transcript reads as
 * prompt, answer, and a receipt for the work in between.
 */
