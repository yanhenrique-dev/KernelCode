import type { ReactNode } from "react";

import type { Block } from "../model/session";
import {
  isProseBlock,
  needsApproval,
  type TurnItem,
} from "../model/transcriptActivity";
import {
  isCompactFollowUpItem,
  isCurrentTurnItem,
  type TranscriptTurnModel,
} from "../model/transcriptTurnView";
import { turnItemKey } from "../model/transcriptTurns";
import { ActivityPhases, SubagentStack } from "./TranscriptActivity";
import { TranscriptBlock } from "./TranscriptBlock";
import { InitialThinking } from "./TranscriptChrome";
import { LaunchedSessions } from "./LaunchedSessions";
import { MonoWorkApprovals } from "./TranscriptToolCallBlock";
import type { TranscriptTurnView } from "./TranscriptTurn";
import { renderTranscriptFoldDetails } from "./TranscriptTurnFold";
import { renderTranscriptTurnHeader } from "./TranscriptTurnHeader";

type Props = {
  model: TranscriptTurnModel;
  turn: Block[];
  absoluteIndex: number;
  view: TranscriptTurnView;
};

/** The turn's body: its items in order, with the work fold where it belongs. */
export function TranscriptTurnItems({
  model,
  turn,
  absoluteIndex,
  view,
}: Props) {
  const {
    visible,
    transcriptLayout,
    isMonoChat,
    seenBlocks,
    wasVisible,
    editableUserBlockId,
  } = view;
  const {
    cwd,
    agentMascot,
    messageDeliveries,
    onRetryMessage,
    sessionBusy = false,
    onApproval,
    onSaveNote,
    onSendDraft,
    onRemoveDraft,
    onOpenFile,
    onOpenDiff,
    onOpenPlan,
    latestPlanId,
    latestTaskBlockId,
    onBuildPlan,
    planBuildTargets = true,
    harness,
    model: planModel,
    modelSettings,
    onEditLastTurn,
    editingLastTurn = false,
    onShowWork,
    activeWorkTurnId,
    onOpenSession,
    launchedSessions,
    openSessionId,
    historicalBlockIds,
  } = view.props;

  const foldLineRow = renderTranscriptTurnHeader({
    model,
    turn,
    t: view.t,
    agentMascot,
    activeWorkTurnId,
    onShowWork,
    toggleWork: view.toggleWork,
  });

  const renderItem = (item: TurnItem, itemIndex: number): ReactNode =>
    item.type === "subagents" && !model.inlineWork ? (
      <SubagentStack
        key={item.blocks[0].id}
        blocks={item.blocks}
        cwd={cwd}
        live={model.live}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
      />
    ) : item.type !== "block" ? (
      model.inlineWork ? (
        <MonoWorkApprovals
          key={item.blocks[0].id}
          blocks={item.blocks}
          cwd={cwd}
          onApproval={onApproval}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      ) : itemIndex === model.initialThinkingAt ? (
        <InitialThinking
          key={item.blocks[0].id}
          live={visible && !model.settled}
        />
      ) : (
        <ActivityPhases
          key={item.blocks[0].id}
          blocks={item.blocks}
          cwd={cwd}
          done={
            model.settled ||
            itemIndex < model.foldedAt ||
            (model.answering && !model.workStillRunning)
          }
          onApproval={onApproval}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      )
    ) : (
      <TranscriptBlock
        key={item.block.id}
        block={item.block}
        revealOnMount={
          visible &&
          wasVisible.current &&
          !historicalBlockIds?.has(item.block.id) &&
          !seenBlocks.current!.has(item.block.id)
        }
        layout={transcriptLayout}
        bubbleTail={!!agentMascot}
        localMedia={isMonoChat}
        compactFollowUp={isCompactFollowUpItem(
          item,
          itemIndex,
          model.items,
          model.inlineWork,
          model.stacksIntoNextTurn,
        )}
        stackedOnPrevious={
          itemIndex === 0
            ? model.stackedOnPreviousTurn
            : isCompactFollowUpItem(
                model.items[itemIndex - 1],
                itemIndex - 1,
                model.items,
                model.inlineWork,
                model.stacksIntoNextTurn,
              )
        }
        delivery={messageDeliveries?.get(item.block.id)}
        onRetryMessage={onRetryMessage}
        visible={item.block.role === "user" ? visible : undefined}
        stickyIndex={absoluteIndex + 1}
        // Prose reads the same wherever it lands: under the fold line at the
        // top of the turn, or under the work it follows.
        underLine={
          isProseBlock(item.block) &&
          (model.items[itemIndex - 1]?.type === "activity" ||
            model.items[itemIndex - 1]?.type === "subagents" ||
            (itemIndex === model.foldLineAt && model.showFoldLine))
        }
        onApproval={onApproval}
        onSaveNote={onSaveNote}
        onSendDraft={onSendDraft}
        onRemoveDraft={onRemoveDraft}
        onOpenFile={onOpenFile}
        onOpenDiff={onOpenDiff}
        onOpenPlan={onOpenPlan}
        latestPlanId={latestPlanId}
        latestTaskBlockId={latestTaskBlockId}
        onBuildPlan={onBuildPlan}
        planBusy={!!view.props.busy}
        sessionBusy={sessionBusy}
        planHarness={planBuildTargets ? harness : undefined}
        planModel={planModel}
        planModelSettings={modelSettings}
        cwd={cwd}
        onEditLastTurn={
          onEditLastTurn &&
          model.settled &&
          item.block.role === "user" &&
          item.block.id === editableUserBlockId &&
          !item.block.draft
            ? onEditLastTurn
            : undefined
        }
        editing={
          editingLastTurn &&
          item.block.role === "user" &&
          item.block.id === editableUserBlockId
        }
      />
    );

  return (
    <>
      {model.items
        .flatMap((item, itemIndex) => {
          // The header carries the process; only approvals need a row in the
          // chat. The full turn remains in the activity sidebar.
          if (
            model.inlineWork &&
            item.type !== "block" &&
            !item.blocks.some(needsApproval)
          )
            return itemIndex === model.foldLineAt ? [foldLineRow] : [];
          const fold = model.fold;
          if (fold && itemIndex >= fold.start && itemIndex <= fold.end) {
            if (itemIndex !== fold.start) return [];
            return [
              foldLineRow,
              ...renderTranscriptFoldDetails(model, renderItem),
            ];
          }
          const row = (
            <div
              key={turnItemKey(item)}
              data-transcript-search-item
              data-transcript-search-current={
                isCurrentTurnItem(item, model.searchCurrent) || undefined
              }
              className={`flow-root ${
                isCompactFollowUpItem(
                  item,
                  itemIndex,
                  model.items,
                  model.inlineWork,
                  model.stacksIntoNextTurn,
                )
                  ? "pb-0"
                  : "pb-1"
              }`}
            >
              {renderItem(item, itemIndex)}
            </div>
          );
          // A launch's cards follow the reply after it once that reply has
          // finished streaming (CSS holds them through its fade). That never
          // reverts, so a report back reopening the turn does not take them
          // away again.
          const launches = model.launchCards.afterItem.get(itemIndex);
          const cards =
            launches &&
            (model.settled ||
              itemIndex < model.items.length - 1 ||
              (item.type === "block" && !item.block.streaming))
              ? [
                  <LaunchedSessions
                    key={`launches-${turnItemKey(item)}`}
                    launches={launches}
                    turnId={model.turnId}
                    turn={turn}
                    launchedSessions={launchedSessions}
                    openSessionId={openSessionId}
                    onOpenSession={onOpenSession}
                    spacing="pb-3"
                  />,
                ]
              : [];
          if (itemIndex !== model.foldLineAt) return [row, ...cards];
          return [foldLineRow, row, ...cards];
        })
        .concat(model.foldLineAt >= model.items.length ? [foldLineRow] : [])}
    </>
  );
}
