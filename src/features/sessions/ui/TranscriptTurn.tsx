import { memo, type ReactNode, type RefObject } from "react";

import { ArtifactCard } from "../../artifacts/ui/ArtifactCard";
import type { useLocale } from "../../../shared/lib/locale";
import { artifactCards } from "../../artifacts/data/artifacts";
import {
  REMOVE_DELIVERABLE_EVENT,
  deliverablesOf,
} from "../model/deliverables";
import { DeliverableCard } from "./DeliverableCard";
import { monoSpawnedSessions } from "../../monos/model/monoSpawnedSessions";
import { OrchestrationPreview } from "../../orchestration/ui/OrchestrationPreview";
import { useTranscriptLayout } from "../hooks/useTranscriptLayout";
import { harnessForTurn } from "../model/secondOpinion";
import type { Block } from "../model/session";
import {
  activityStillRunning,
  firstFoldableIndex,
  foldableWork,
  foldedBlocks,
  initialThinkingIndex,
  isProseBlock,
  joinedTurnStart,
  lastActivityIndex,
  monoTurnLatestStart,
  monoTurnRuns,
  needsApproval,
  opensNewStretch,
  turnCopyText,
  workKind,
  workSummaryLine,
  type TurnItem,
} from "../model/transcriptActivity";
import { TranscriptTurnCache } from "../model/transcriptTurnCache";
import {
  launchAnchors,
  monoTurnUserBlock,
  stacksAfterReaction,
  sumDurations,
  turnDuration,
  turnItemKey,
  turnUserBlock,
} from "../model/transcriptTurns";
import {
  ActivityPhases,
  SubagentStack,
} from "./TranscriptActivity";
import { TranscriptBlock } from "./TranscriptBlock";
import {
  DaySeparator,
  InitialThinking,
  LiveFoldTitle,
  TurnRow,
  WorkFoldLine,
} from "./TranscriptChrome";
import { AgentTranscriptProps } from "./AgentTranscriptProps";
import { HistoryTurn } from "./HistoryTurn";
import { LaunchedSessions } from "./LaunchedSessions";
import { MonoTurnHeader } from "./MonoTurnHeader";
import { MonoWorkApprovals } from "./TranscriptToolCallBlock";
import {
  formatWorkingDuration,
  TurnDuration,
} from "./TranscriptTurnStatus";

/** Parent-owned state the turn view reads while rendering one turn. */
export type TranscriptTurnView = {
  props: AgentTranscriptProps;
  t: ReturnType<typeof useLocale>["t"];
  turns: Block[][];
  blocks: Block[];
  activeTurnIndex: number;
  turnCache: TranscriptTurnCache;
  undeliveredMessageIds: ReadonlySet<string>;
  openWork: Record<string, boolean>;
  toggleWork: (turnId: string, currentlyOpen: boolean) => void;
  visible: boolean;
  preparingHandoff: boolean;
  currentModelName?: string;
  waitingForApproval: boolean;
  transcriptLayout: ReturnType<typeof useTranscriptLayout>;
  isMonoChat: boolean;
  seenBlocks: RefObject<Set<string> | null>;
  wasVisible: RefObject<boolean>;
  searchCurrent: string | null;
  editableUserBlockId?: string;
  anchorTurn: boolean;
  promptAnchor: boolean;
};

type Props = {
  turn: Block[];
  absoluteIndex: number;
  view: TranscriptTurnView;
};

/** One conversation turn: prompt, work fold, blocks, launches and footer actions. */
function TranscriptTurnContent({ turn, absoluteIndex, view }: Props) {
  const {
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
  } = view;
  const {
    busy,
    sessionBusy = false,
    cwd,
    agentName,
    agentMascot,
    inlineWork = false,
    messageDeliveries,
    onRetryMessage,
    onShowWork,
    activeWorkTurnId,
    onOpenSession,
    launchedSessions,
    openSessionId,
    daySeparators = false,
    hideTurnMetrics = false,
    harness,
    model,
    modelSettings,
    pendingQuestion = false,
    backgroundTasks,
    onApproval,
    onSaveNote,
    onSendDraft,
    onRemoveDraft,
    onOpenFile,
    onOpenArtifact,
    onOpenDiff,
    onOpenPlan,
    latestPlanId,
    latestTaskBlockId,
    onBuildPlan,
    planBuildTargets = true,
    onSecondOpinion,
    onHandoff,
    onEditLastTurn,
    editingLastTurn = false,
    latestTurnAccessory,
    parked = false,
    managed = false,
    historicalBlockIds,
  } = props;

          const isLastTurn = absoluteIndex === turns.length - 1;
          // A Mono's own follow-up replies join the turn they follow; each
          // run keeps its prompt, but the turn reads as one message.
          const runs = inlineWork ? monoTurnRuns(turn) : [turn];
          const userBlock = inlineWork
            ? monoTurnUserBlock(runs[0], messageDeliveries)
            : turnUserBlock(turn, managed);
          const lastRun =
            runs.length > 1
              ? monoTurnUserBlock(runs[runs.length - 1], messageDeliveries)
              : userBlock;
          const habit = turn[0].monoHabit;
          // Older saved reports may have lost their habit tag. A Mono's
          // standalone reply still needs its identity and response actions.
          const standaloneReply =
            !userBlock && !!(agentName || habit) && turn.some(isProseBlock);
          const durationMs =
            runs.length > 1
              ? sumDurations(
                  runs.map(
                    (run) =>
                      monoTurnUserBlock(run, messageDeliveries)?.durationMs,
                  ),
                )
              : (userBlock?.durationMs ?? turnDuration(turn));
          // The interrupt block stays in the data for resume; only its
          // presentation moves beside the duration below.
          const interrupted = turn.some(
            (block) => block.notice === "interrupt",
          );
          const settled = !(
            busy &&
            !standaloneReply &&
            absoluteIndex === activeTurnIndex
          );
          const proposals = turn.filter((block) => block.orchestration);
          const artifacts = artifactCards(turn);
          const deliverables = deliverablesOf(turn);
          // Proposals are turn results, like the changes card. Keep them out
          // of the live work and append them after all of the lead's output.
          const items = turnCache.turnItems(turn, settled, {
            managed,
            inlineWork,
            undeliveredMessageIds,
          });
          // Earlier activity groups have already been followed by prose or
          // more work. Only the last one can still be the live group.
          const foldedAt = lastActivityIndex(items);
          const initialThinkingAt = initialThinkingIndex(items);
          const startedAt =
            userBlock?.startedAt ??
            habit?.at ??
            turn[0].startedAt ??
            joinedTurnStart(turns, absoluteIndex);
          const previousTurn = turns[absoluteIndex - 1];
          const previousAt = !previousTurn
            ? undefined
            : inlineWork
              ? monoTurnLatestStart(previousTurn)
              : (turnUserBlock(previousTurn, managed)?.startedAt ??
                previousTurn[0].monoHabit?.at ??
                previousTurn[0].startedAt);
          const stampAt =
            daySeparators &&
            startedAt != null &&
            opensNewStretch(startedAt, previousAt)
              ? startedAt
              : undefined;
          // The agent starting its answer is the end of the work: fold the
          // groups then, not when the turn finally settles, so the collapse
          // never lands under the text you have already started reading.
          const answering =
            foldedAt >= 0 &&
            items
              .slice(foldedAt + 1)
              .some(
                (item) => item.type === "block" && isProseBlock(item.block),
              );
          const workStillRunning = activityStillRunning(turn);
          // The model is working for the whole active turn, including prose
          // between tool calls and while the answer streams. It stops only
          // when the turn settles or the model is waiting on the reader.
          const workAnimating = !waitingForApproval && !pendingQuestion;
          // New turns carry immutable model provenance. Legacy turns do not,
          // so omit their model instead of rewriting history from the picker.
          const turnModel = userBlock?.turnModel;
          const turnHarness = harness
            ? (turnModel?.harness ?? harnessForTurn(blocks, turn, harness))
            : undefined;
          // Work the turn has already answered for folds away behind one line,
          // leaving the prompt and the answer to it.
          const turnId = turn[0].id;
          const spawnedSessions = inlineWork ? monoSpawnedSessions(turn) : [];
          const launchCards = launchAnchors(items, spawnedSessions);
          const fold = inlineWork ? undefined : foldableWork(items);
          const folded = fold ? foldedBlocks(items, fold) : [];
          const summarizedWork = inlineWork
            ? items.flatMap((item) =>
                item.type === "block" ? [] : item.blocks,
              )
            : folded;
          // A turn id is provider data: `__proto__` must not borrow a value
          // from Object.prototype and open a fold that was never toggled.
          const workOpen = Object.hasOwn(openWork, turnId)
            ? openWork[turnId]
            : false;
          // The fold line is the turn's status line from the first token to
          // the last: the mark, and the clock beside it. It never moves, so a
          // turn settling does not shuffle the layout around the answer.
          const live = visible && !settled && !preparingHandoff;
          // Yielding with a command still running is not the end of the turn:
          // keep the live line (and its clock) while the background work runs.
          // The session carries the commands, not the turn that left them, so
          // only the last turn may claim them — earlier turns keep their
          // finished summary instead of all showing the same background line.
          const background =
            absoluteIndex === turns.length - 1 ? (backgroundTasks ?? []) : [];
          const workingTitle =
            live || (visible && !preparingHandoff && background.length > 0);
          // A Mono's turns are its own, whichever model ran them.
          const turnModelName =
            agentName ??
            turnModel?.name ??
            (live ? currentModelName : undefined);
          // The fold line speaks for the main agent only. A delegated run has
          // its own row, which says who is working and how it went, so saying
          // it again here would be two lines telling the same story.
          const foldTitle: ReactNode =
            habit || standaloneReply ? (
              (agentName ?? habit?.name)
            ) : workingTitle ? (
              <LiveFoldTitle
                startedAt={startedAt}
                paused={waitingForApproval}
                waitingLabel={
                  managed && waitingForApproval
                    ? t("transcript.waiting_orchestrator")
                    : pendingQuestion
                      ? t("transcript.waiting_answers")
                      : undefined
                }
                background={background}
                modelName={turnModelName}
              />
            ) : agentMascot && agentName ? (
              // A Mono signs its settled turns with just its mascot and name.
              <span className="font-medium text-content/80">{agentName}</span>
            ) : durationMs != null ? (
              formatWorkingDuration(durationMs, turnModelName, true, t)
            ) : inlineWork && turnModelName ? (
              turnModelName
            ) : (
              workSummaryLine(summarizedWork, false, t)
            );
          const shownFoldTitle: ReactNode = interrupted ? (
            <>
              {foldTitle} <span>{t("session.interrupt.suffix")}</span>
            </>
          ) : foldTitle;
          // A Mono that only reacted answered on the message itself.
          const reactedOnly =
            inlineWork &&
            !live &&
            items.every(
              (item) => item.type === "block" && item.block.role === "user",
            ) &&
            items.some(
              (item) => item.type === "block" && !!item.block.monoReaction,
            );
          // The row belongs to the answer: a turn restored without timing
          // still keeps copy and save. Live turns do not need the text yet.
          const copyText = settled
            ? turnCopyText(
                inlineWork
                  ? items.flatMap((item) =>
                      item.type === "block" ? [item.block] : [],
                    )
                  : turn,
              )
            : "";
          const showFoldLine =
            !reactedOnly &&
            (!!habit ||
              standaloneReply ||
              live ||
              durationMs != null ||
              (inlineWork
                ? items.some(
                    (item) =>
                      item.type !== "block" || item.block.role !== "user",
                  )
                : !!fold));
          // It sits where the work starts, from before there is any: the row
          // is there from the first token, so nothing shoves the answer down
          // when the turn folds.
          const firstWork =
            habit || standaloneReply
              ? 0
              : inlineWork
                ? items.findIndex(
                    (item) =>
                      item.type !== "block" || item.block.role !== "user",
                  )
                : firstFoldableIndex(items);
          const foldLineAt = fold
            ? fold.start
            : firstWork >= 0
              ? firstWork
              : items.length;
          const isCurrentItem = (item: TurnItem) =>
            item.type === "block"
              ? item.block.id === searchCurrent
              : item.blocks.some((block) => block.id === searchCurrent);
          // A reaction hides the reply between two messages, so the next
          // turn's message stacks onto this one as if nothing came between.
          const stacksIntoNextTurn =
            reactedOnly &&
            stacksAfterReaction(
              turn,
              turns[absoluteIndex + 1],
              daySeparators,
            );
          const stackedOnPreviousTurn =
            inlineWork &&
            !!previousTurn &&
            previousTurn.every((block) => block.role === "user") &&
            stacksAfterReaction(previousTurn, turn, daySeparators);
          const isCompactFollowUp = (item: TurnItem, index: number) => {
            const next = items[index + 1];
            return (
              inlineWork &&
              item.type === "block" &&
              item.block.role === "user" &&
              (next
                ? next.type === "block" && next.block.role === "user"
                : stacksIntoNextTurn)
            );
          };
          const renderItem = (item: TurnItem, itemIndex: number) =>
            item.type === "subagents" && !inlineWork ? (
              <SubagentStack
                key={item.blocks[0].id}
                blocks={item.blocks}
                cwd={cwd}
                live={live}
                onOpenFile={onOpenFile}
                onOpenDiff={onOpenDiff}
              />
            ) : item.type !== "block" ? (
              inlineWork ? (
                <MonoWorkApprovals
                  key={item.blocks[0].id}
                  blocks={item.blocks}
                  cwd={cwd}
                  onApproval={onApproval}
                  onOpenFile={onOpenFile}
                  onOpenDiff={onOpenDiff}
                />
              ) : itemIndex === initialThinkingAt ? (
                <InitialThinking
                  key={item.blocks[0].id}
                  live={visible && !settled}
                />
              ) : (
                <ActivityPhases
                  key={item.blocks[0].id}
                  blocks={item.blocks}
                  cwd={cwd}
                  done={
                    settled ||
                    itemIndex < foldedAt ||
                    (answering && !workStillRunning)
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
                compactFollowUp={isCompactFollowUp(item, itemIndex)}
                stackedOnPrevious={
                  itemIndex === 0
                    ? stackedOnPreviousTurn
                    : isCompactFollowUp(items[itemIndex - 1], itemIndex - 1)
                }
                delivery={messageDeliveries?.get(item.block.id)}
                onRetryMessage={onRetryMessage}
                visible={item.block.role === "user" ? visible : undefined}
                stickyIndex={absoluteIndex + 1}
                // Prose reads the same wherever it lands: under the fold
                // line at the top of the turn, or under the work it follows.
                underLine={
                  isProseBlock(item.block) &&
                  (items[itemIndex - 1]?.type === "activity" ||
                    items[itemIndex - 1]?.type === "subagents" ||
                    (itemIndex === foldLineAt && showFoldLine))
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
                planBusy={!!busy}
                sessionBusy={sessionBusy}
                planHarness={planBuildTargets ? harness : undefined}
                planModel={model}
                planModelSettings={modelSettings}
                cwd={cwd}
                onEditLastTurn={
                  onEditLastTurn &&
                  settled &&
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
          // The fold reaches across a stack of delegated runs, but those rows
          // do not collapse with it: they are lifted out and parked under the
          // work, where they stay put however often it re-folds.
          const foldEntries = fold
            ? items.slice(fold.start, fold.end + 1).map((entry, offset) => ({
                entry,
                index: fold.start + offset,
              }))
            : [];
          const foldSubagents = foldEntries.filter(
            ({ entry }) => entry.type === "subagents",
          );
          const foldWork = foldEntries.filter(
            ({ entry }) => entry.type !== "subagents",
          );
          const foldLineRow = (
            <TurnRow key="work-fold" folded={!showFoldLine}>
              {inlineWork ? (
                <MonoTurnHeader
                  blocks={turn}
                  title={shownFoldTitle}
                  name={turnModelName}
                  harness={turnHarness}
                  agentMascot={agentMascot}
                  active={!settled}
                  live={live}
                  waitingForAnswers={!!pendingQuestion}
                  backgroundTasks={background}
                  onShowWork={
                    onShowWork ? () => onShowWork(turnId, turn) : undefined
                  }
                  workExpanded={activeWorkTurnId === turnId}
                  searchCurrent={
                    turn.some((block) => block.id === searchCurrent) &&
                    !items.some((item) =>
                      item.type === "block"
                        ? item.block.id === searchCurrent
                        : item.blocks.some(
                            (block) =>
                              block.id === searchCurrent &&
                              needsApproval(block),
                          ),
                    )
                  }
                />
              ) : (
                <WorkFoldLine
                  title={shownFoldTitle}
                  kind={workKind(summarizedWork)}
                  harness={turnHarness}
                  agentMascot={agentMascot}
                  live={live}
                  working={workAnimating}
                  expandable={!!fold}
                  open={workOpen && !!fold}
                  onToggle={() => toggleWork(turnId, workOpen)}
                />
              )}
            </TurnRow>
          );
          return (
            <HistoryTurn
              key={turn[0].id}
              id={turnId}
              // A stacked message sits as close as one in the same turn, so
              // the gap between turns gives way.
              className={`transcript-turn flex min-w-0 flex-col${inlineWork && !reactedOnly ? " transcript-turn-mono" : ""}${stacksIntoNextTurn ? " -mb-1" : ""}${
                isLastTurn ? " transcript-turn-live" : ""
              }${
                promptAnchor && anchorTurn && isLastTurn && userBlock
                  ? " transcript-turn-anchor"
                  : ""
              }`}
            >
              {stampAt != null ? <DaySeparator at={stampAt} /> : null}
              {items
                .flatMap((item, itemIndex) => {
                  // The header carries the process; only approvals need a row
                  // in the chat. The full turn remains in the activity sidebar.
                  if (
                    inlineWork &&
                    item.type !== "block" &&
                    !item.blocks.some(needsApproval)
                  )
                    return itemIndex === foldLineAt ? [foldLineRow] : [];
                  const inFold =
                    !!fold && itemIndex >= fold.start && itemIndex <= fold.end;
                  if (inFold) {
                    if (itemIndex !== fold.start) return [];
                    return [
                      foldLineRow,
                      <TurnRow key="work-details" folded={!workOpen}>
                        {() =>
                          foldWork.map(({ entry, index }, offset) => (
                            <div
                              key={turnItemKey(entry)}
                              data-transcript-search-item
                              data-transcript-search-current={
                                isCurrentItem(entry) || undefined
                              }
                              className={`flow-root pb-1 last:pb-0 pl-5 zen-fold-rail ${
                                offset === foldWork.length - 1
                                  ? "zen-fold-tail"
                                  : ""
                              }${
                                // Prose the trail holds is the agent talking
                                // while it works; the marker lets it read as
                                // process, not result.
                                entry.type === "block" &&
                                isProseBlock(entry.block)
                                  ? " zen-fold-prose"
                                  : ""
                              }`}
                            >
                              {renderItem(entry, index)}
                            </div>
                          ))
                        }
                      </TurnRow>,
                      // Delegated runs sit under the agent's own work, not
                      // among it: they are a second thing the turn is doing,
                      // and reading them as the first steps of the main trail
                      // is what made them look like its work.
                      ...foldSubagents.map(({ entry, index }) => (
                        <div
                          key={turnItemKey(entry)}
                          data-transcript-search-item
                          data-transcript-search-current={
                            isCurrentItem(entry) || undefined
                          }
                          className="flow-root pb-1"
                        >
                          {renderItem(entry, index)}
                        </div>
                      )),
                    ];
                  }
                  const row = (
                    <div
                      key={turnItemKey(item)}
                      data-transcript-search-item
                      data-transcript-search-current={
                        isCurrentItem(item) || undefined
                      }
                      className={`flow-root ${isCompactFollowUp(item, itemIndex) ? "pb-0" : "pb-1"}`}
                    >
                      {renderItem(item, itemIndex)}
                    </div>
                  );
                  // A launch's cards follow the reply after it once that reply
                  // has finished streaming (CSS holds them through its fade).
                  // That never reverts, so a report back reopening the turn
                  // does not take them away again.
                  const launches = launchCards.afterItem.get(itemIndex);
                  const cards =
                    launches &&
                    (settled ||
                      itemIndex < items.length - 1 ||
                      (item.type === "block" && !item.block.streaming))
                      ? [
                          <LaunchedSessions
                            key={`launches-${turnItemKey(item)}`}
                            launches={launches}
                            turnId={turnId}
                            turn={turn}
                            launchedSessions={launchedSessions}
                            openSessionId={openSessionId}
                            onOpenSession={onOpenSession}
                            spacing="pb-3"
                          />,
                        ]
                      : [];
                  if (itemIndex !== foldLineAt) return [row, ...cards];
                  return [foldLineRow, row, ...cards];
                })
                .concat(foldLineAt >= items.length ? [foldLineRow] : [])}
              {settled &&
                proposals
                  .filter((block) => block.orchestration?.status !== "planning")
                  .map((block) => (
                    <div
                      key={block.id}
                      className="px-4 pt-1 pb-2"
                      data-orchestration-result
                    >
                      <OrchestrationPreview block={block} busy={!!busy} />
                    </div>
                  ))}
              {/* Launches no reply followed wait for the turn to end. */}
              {settled && launchCards.atEnd.length > 0
                ? (
                    <LaunchedSessions
                      launches={launchCards.atEnd}
                      turnId={turnId}
                      turn={turn}
                      launchedSessions={launchedSessions}
                      openSessionId={openSessionId}
                      onOpenSession={onOpenSession}
                      spacing={artifacts.length > 0 ? "pb-1" : "pb-3"}
                    />
                  )
                : null}
              {settled && deliverables.length > 0 ? (
                <div
                  data-deliverable-results
                  className="flex flex-col gap-2 px-4 pt-1 pb-3"
                >
                  {deliverables.map((file) => (
                    <DeliverableCard
                      key={file.path}
                      file={file}
                      onRemove={(path: string) =>
                        window.dispatchEvent(
                          new CustomEvent(REMOVE_DELIVERABLE_EVENT, {
                            detail: { path },
                          }),
                        )
                      }
                    />
                  ))}
                </div>
              ) : null}
              {settled && artifacts.length > 0 ? (
                <div
                  data-artifact-results
                  className="flex flex-col gap-2 px-4 pt-1 pb-3"
                >
                  {artifacts.map((card) => (
                    <ArtifactCard
                      key={card.id}
                      card={card}
                      onOpen={onOpenArtifact}
                    />
                  ))}
                </div>
              ) : null}
              {/* The accessory keeps the pane's props, which go stale once parked. */}
              {isLastTurn && latestTurnAccessory && !parked
                ? latestTurnAccessory
                : null}
              {settled &&
              !reactedOnly &&
              (durationMs != null ||
                standaloneReply ||
                (inlineWork && firstWork >= 0) ||
                interrupted ||
                !!copyText) ? (
                <TurnDuration
                  turnId={turnId}
                  revealOnHover={inlineWork}
                  elapsedMs={durationMs ?? null}
                  label={
                    standaloneReply ? (agentName ?? habit?.name) : undefined
                  }
                  metrics={hideTurnMetrics ? undefined : userBlock?.turnMetrics}
                  interrupted={interrupted}
                  labelHidden={showFoldLine}
                  modelName={turnModelName}
                  completedAt={
                    habit?.at ??
                    (runs.length > 1 && lastRun?.startedAt != null
                      ? lastRun.startedAt + (lastRun.durationMs ?? 0)
                      : startedAt != null
                        ? startedAt + (durationMs ?? 0)
                        : undefined)
                  }
                  copyText={copyText}
                  onSaveNote={onSaveNote}
                  onShowWork={
                    inlineWork && onShowWork
                      ? () => onShowWork(turnId, turn)
                      : undefined
                  }
                  workExpanded={activeWorkTurnId === turnId}
                  harness={turnHarness}
                  fromHarness={turnHarness}
                  fromModel={turnModel?.id}
                  onSecondOpinion={
                    onSecondOpinion
                      ? (target) => onSecondOpinion(target, turn)
                      : undefined
                  }
                  onHandoff={
                    onHandoff ? (target) => onHandoff(target, turn) : undefined
                  }
                />
              ) : null}
            </HistoryTurn>
          );
}

/** Compare the transcript-wide values a turn reads, ignoring the live blocks. */
function sameTurnProps(
  previous: AgentTranscriptProps,
  next: AgentTranscriptProps,
): boolean {
  // This runs for every mounted turn on every streaming commit, so avoid the
  // Set allocation the union used to make. Equal key counts plus an own-key
  // check compare the same union of keys a prop going from absent to present
  // (for example activeWorkTurnId) is still a real change.
  if (previous === next) return true;
  const before = Object.keys(previous) as Array<keyof AgentTranscriptProps>;
  const after = Object.keys(next) as Array<keyof AgentTranscriptProps>;
  if (before.length !== after.length) return false;
  for (const key of before) {
    if (key === "blocks") continue;
    if (!Object.hasOwn(next, key) || previous[key] !== next[key]) return false;
  }
  return true;
}

function sameTurnView(
  previous: TranscriptTurnView,
  next: TranscriptTurnView,
  turn: Block[],
  index: number,
): boolean {
  const turnId = turn[0].id;
  if (
    previous.visible !== next.visible ||
    previous.activeTurnIndex !== next.activeTurnIndex ||
    previous.openWork[turnId] !== next.openWork[turnId] ||
    previous.searchCurrent !== next.searchCurrent ||
    previous.transcriptLayout !== next.transcriptLayout ||
    previous.isMonoChat !== next.isMonoChat ||
    previous.currentModelName !== next.currentModelName ||
    previous.waitingForApproval !== next.waitingForApproval ||
    previous.preparingHandoff !== next.preparingHandoff ||
    previous.editableUserBlockId !== next.editableUserBlockId ||
    previous.anchorTurn !== next.anchorTurn ||
    previous.promptAnchor !== next.promptAnchor ||
    previous.undeliveredMessageIds !== next.undeliveredMessageIds ||
    previous.turnCache !== next.turnCache ||
    previous.toggleWork !== next.toggleWork ||
    previous.t !== next.t ||
    !sameTurnProps(previous.props, next.props)
  ) {
    return false;
  }
  // A turn's own array is stable unless its content changed. Its neighbours
  // are only compared by identity: a new turn must re-render the one before
  // it, while the live turn's streaming text must not touch older rows.
  return (
    previous.turns.length === next.turns.length &&
    previous.turns[index - 1] === next.turns[index - 1] &&
    previous.turns[index + 1] === next.turns[index + 1]
  );
}

/**
 * React re-creates every row element when the live turn streams. Without this
 * memo, every mounted historical turn re-ran its activity grouping and footer
 * work on each ~30 Hz flush; `turn` identity is the cheap signal that a turn's
 * own content changed.
 */
export const TranscriptTurn = memo(
  TranscriptTurnContent,
  (previous, next) =>
    previous.turn === next.turn &&
    previous.absoluteIndex === next.absoluteIndex &&
    sameTurnView(previous.view, next.view, next.turn, next.absoluteIndex),
);
