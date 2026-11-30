import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMeasuredHistory } from "./useMeasuredHistory";
import { ToolDetailSession } from "./useToolDetail";
import {
  TranscriptWindow,
  transcriptVirtualizationEnabled,
  type TranscriptWindowHandle,
} from "./TranscriptWindow";
import { useReplyReflowAnchor } from "./useReplyReflowAnchor";
import type { AgentTranscriptProps } from "./AgentTranscriptProps";
import { monoReactionBlocks } from "../../monos/model/monoReaction";
import {
  isHarnessAuthError,
  supportsHarnessLogin,
} from "../../../integrations/harness/core/authSupport";
import { resolveModel } from "../model/models";
import { TranscriptTurnCache } from "../model/transcriptTurnCache";
import { hasPendingApproval } from "../model/session";
import { TranscriptPacing, TranscriptVisibility } from "./transcriptVisibility";
import { useTranscriptLayout } from "../hooks/useTranscriptLayout";
import { useReplyAnnouncement } from "./useReplyAnnouncement";
import { useTranscriptReveal } from "./useTranscriptReveal";
import { useTranscriptSearch } from "./useTranscriptSearch";
import { useTranscriptScrollEngine } from "./useTranscriptScrollEngine";
import {
  FIRST_PAINT_TURNS,
  useTranscriptHistory,
} from "./useTranscriptHistory";
import { useVirtualTurnSelection } from "./useVirtualTurnSelection";
import { useWindowStartMargin } from "./useWindowStartMargin";
import { TranscriptLead } from "./TranscriptLead";
import { useTranscriptAnchor } from "../hooks/useTranscriptAnchor";
import { useBottomChatMotion } from "../hooks/useBottomChatMotion";
import { useTranscriptSelection } from "../hooks/useTranscriptSelection";
import { TranscriptSelectionMenu } from "./TranscriptSelectionMenu";
import {
  lastUserBlockId,
  userTurnCount,
} from "../model/transcriptTurns";
import { lastUserTurnBlock } from "../model/editLastTurn";
import { useLocale } from "../../../shared/lib/locale";
import { useTurnScrollAnchor } from "./TranscriptActivity";

export { MonoActivityTrail } from "./TranscriptActivity";
import { TranscriptTurn, type TranscriptTurnView } from "./TranscriptTurn";
import { TranscriptContent } from "./TranscriptChrome";

const INITIAL_TURNS = 20;
const TURN_PAGE_SIZE = 20;
/**
 * How long the reader stays back at the end before the history they paged in
 * above unmounts. Each turn retains its DOM, fibers and markdown output.
 */
const HISTORY_TRIM_DELAY_MS = 2000;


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
  virtualize,} = props;
  const { t } = useLocale();
  const isMonoChat = !!agentMascot;
  const blocks = useMemo(() => {
    // A Mono's reaction sits on the message it answers, not in a bubble.
    const chatBlocks = isMonoChat
      ? monoReactionBlocks(sourceBlocks)
      : sourceBlocks;
    if (!harness || !supportsHarnessLogin(harness)) return chatBlocks;
    const visibleBlocks = chatBlocks.filter(
      (block) =>
        !(
          block.role === "system" &&
          block.notice === "error" &&
          isHarnessAuthError(block.text)
        ),
    );
    return visibleBlocks.length === chatBlocks.length
      ? chatBlocks
      : visibleBlocks;
  }, [harness, isMonoChat, sourceBlocks]);
  const editableUserBlockId = useMemo(
    () => lastUserTurnBlock(blocks)?.id,
    [blocks],
  );
  const seenBlocks = useRef<Set<string> | null>(null);
  const seenFirstId = useRef<string | undefined>(undefined);
  const seenCount = useRef(0);
  if (!seenBlocks.current) {
    seenBlocks.current = new Set(
      blocks.filter((block) => block.text).map((block) => block.id),
    );
    seenFirstId.current = blocks[0]?.id;
    seenCount.current = blocks.length;
  }
  useLayoutEffect(() => {
    // A stream only appends blocks and replaces the live tail, so inspect the
    // tail instead of the whole history on every ~30 Hz flush. A prepended
    // page changes the first block: that rare case still scans the page after
    // paint. The render-time set stays untouched: `revealOnMount` reads it
    // before this effect runs.
    const seen = seenBlocks.current!;
    const prepended = seenFirstId.current !== blocks[0]?.id;
    const start = prepended ? 0 : Math.max(0, seenCount.current - 1);
    for (let index = start; index < blocks.length; index += 1) {
      if (blocks[index].text) seen.add(blocks[index].id);
    }
    seenFirstId.current = blocks[0]?.id;
    seenCount.current = blocks.length;
  }, [blocks]);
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
  const historyTrimTimer = useRef(0);
  const trimHistoryRef = useRef(() => {});
  const scheduleHistoryTrim = useCallback(() => {
    clearTimeout(historyTrimTimer.current);
    historyTrimTimer.current = window.setTimeout(
      () => trimHistoryRef.current(),
      HISTORY_TRIM_DELAY_MS,
    );
  }, []);
  const cancelHistoryTrim = useCallback(() => {
    clearTimeout(historyTrimTimer.current);
  }, []);
  useEffect(() => () => clearTimeout(historyTrimTimer.current), []);

  // Keep prompt spacing for this transcript's lifetime, including while it
  // is parked in the pool. A cold historical mount uses its natural height.
  const [anchorTurn, setAnchorTurn] = useState(!!busy);
  const transcriptLayout = useTranscriptLayout();
  const promptAnchor = useTranscriptAnchor() && !bottomAligned;
  const lastUserId = lastUserBlockId(blocks, managed);
  const userTurns = useRef<{
    firstId?: string;
    length: number;
    managed: boolean;
    count: number;
  } | null>(null);
  if (
    !userTurns.current ||
    userTurns.current.firstId !== blocks[0]?.id ||
    userTurns.current.managed !== managed ||
    blocks.length < userTurns.current.length
  ) {
    userTurns.current = {
      firstId: blocks[0]?.id,
      length: blocks.length,
      managed,
      count: userTurnCount(blocks, managed),
    };
  } else if (blocks.length > userTurns.current.length) {
    let count = userTurns.current.count;
    for (
      let index = userTurns.current.length;
      index < blocks.length;
      index += 1
    ) {
      const block = blocks[index];
      if (block.role === "user" && (managed || !block.internal)) count += 1;
    }
    userTurns.current = {
      firstId: userTurns.current.firstId,
      length: blocks.length,
      managed,
      count,
    };
  }
  const {
    scroller,
    scrollerEl,
    setScroller,
    stickToBottom,
    rememberScroll,
    scrollAdjustments,
    restoreScroll,
    pinTranscript,
    distanceFromBottom,
    wheelHold,
  } = useTranscriptScrollEngine({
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
      scroller,
      visible,
      visibleTurnCount,
      openWork,
    });
  const toggleWork = useCallback((turnId: string, currentlyOpen: boolean) => {
    setOpenWork((open) => ({ ...open, [turnId]: !currentlyOpen }));
  }, []);
  // Hidden pooled transcripts are detached, which drops their scroll offset.
  const wasParked = useRef(parked);
  if (wasParked.current !== parked) {
    wasParked.current = parked;
    if (parked) {
      restoreScroll.current = true;
      setSearchCurrent(null);
      setSearchQuery("");
    }
  }
  const { selection, dismissSelection } = useTranscriptSelection(
    scrollerEl,
    onAddToChat !== undefined || onSaveSelectionNote !== undefined,
  );
  const seenUserId = useRef(lastUserId);
  if (lastUserId !== seenUserId.current) {
    seenUserId.current = lastUserId;
    if (lastUserId && !anchorTurn) setAnchorTurn(true);
  }
  const currentModelName = harness
    ? resolveModel(harness, model).name
    : undefined;
  const waitingForApproval = hasPendingApproval(blocks) || pendingQuestion;
  const preparingHandoff = blocks.some(
    (block) =>
      block.role === "handoff" && block.handoff?.status === "preparing",
  );

  useTurnScrollAnchor(scrollerEl, visible, stickToBottom, rememberScroll);
  useReplyReflowAnchor(
    scrollerEl,
    visible,
    stickToBottom,
    rememberScroll,
    scrollAdjustments,
  );

  const [turnCache] = useState(() => new TranscriptTurnCache());
  const undeliveredMessageIds = useMemo(
    () => new Set(messageDeliveries?.keys()),
    [messageDeliveries],
  );
  const turns = turnCache.group(blocks, managed, inlineWork);
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const {
    prepending,
    loadingEarlier,
    loadEarlierError,
    firstVisibleTurn,
    prepareToPrepend,
    loadEarlier,
    resetHistory,
    visibleTurnCountRef,
  } = useTranscriptHistory({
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
  // A scheduled update can land while the chat's own turn is still running.
  let activeTurnIndex = -1;
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const first = turns[index][0];
    if (!first.monoHabit && first.role !== "handoff") {
      activeTurnIndex = index;
      break;
    }
  }
  const hasOpened = useRef(visible);
  hasOpened.current ||= visible;
  useMeasuredHistory(scrollerEl, visible, turns, !!searchQuery, !virtual);
  const startMargin = useWindowStartMargin({
    virtual,
    scroller: scrollerEl,
    visible,
    bottomAligned,
    turnCount: turns.length,
    loadingEarlier,
    loadEarlierError,
  });
  useTranscriptReveal({
    virtual,
    scroller,
    turns: turnsRef,
    windowRef,
    visibleTurnCount: visibleTurnCountRef,
    prepareToPrepend,
    setVisibleTurnCount,
    setOpenWork,
    setSearchCurrent,
    setSearchQuery,
    rememberScroll,
    onRevealReady,
    onNavigateReady,
  });

  refreshChatMotion.current = useBottomChatMotion(
    scrollerEl,
    visible,
    stickToBottom,
    blocks,
    bottomAligned && !!busy && userTurns.current.count === 1,
    !!busy,
    historicalBlockIds,
    bottomAligned,
    wheelHold,
    bottomAligned,
    rememberScroll,
  );

  const announcement = useReplyAnnouncement({
    busy,
    modelName: currentModelName,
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
    preparingHandoff,
    currentModelName,
    waitingForApproval,
    transcriptLayout,
    isMonoChat,
    seenBlocks,
    wasVisible,
    searchCurrent,
    editableUserBlockId,
    anchorTurn,
    promptAnchor,
  };

  return (
    <div
      ref={setScroller}
      className={`agent-transcript h-full overflow-y-auto overscroll-none [overflow-anchor:none] font-mono text-[13px] leading-5${bottomAligned ? " mono-transcript-fades scrollbar-none" : ""}`}
    >
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
      <TranscriptContent
        bottomAligned={bottomAligned}
        busy={!!busy}
        virtual={virtual}
        label={t("transcript.log.label")}
      >
        <TranscriptLead
          onBackToLatest={
            onReturnToLatest
              ? () => {
                  resetHistory();
                  setSearchCurrent(null);
                  setSearchQuery("");
                  onReturnToLatest();
                }
              : undefined
          }
          loadEarlierOnScroll={loadEarlierOnScroll}
          loadingEarlier={loadingEarlier}
          loadEarlierError={loadEarlierError}
          showEarlier={
            !virtual &&
            !loadEarlierOnScroll &&
            (firstVisibleTurn > 0 || hasEarlier)
          }
          onLoadEarlier={() => void loadEarlier()}
        />
        {hasOpened.current ? (
          <TranscriptWindow
            ref={windowRef}
            virtual={virtual}
            turns={turns}
            firstIndex={firstVisibleTurn}
            scroller={scrollerEl}
            startMargin={startMargin}
            shift={prepending}
            keepMounted={selectedTurns}
            estimatedTurnHeight={320}
            cacheKey={sessionId ?? turns[0]?.[0]?.id}
          >
            {(turn, absoluteIndex) => (
              <TranscriptTurn
                key={turn[0].id}
                turn={turn}
                absoluteIndex={absoluteIndex}
                view={turnView}
              />
            )}
          </TranscriptWindow>
        ) : null}
      </TranscriptContent>
      {onAddToChat || onSaveSelectionNote ? (
        <TranscriptSelectionMenu
          selection={selection}
          onAddToChat={onAddToChat}
          onAddToNotes={onSaveSelectionNote}
          onDismiss={dismissSelection}
        />
      ) : null}
    </div>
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
