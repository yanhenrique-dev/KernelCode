import { ArtifactCard } from "../../artifacts/ui/ArtifactCard";
import { OrchestrationPreview } from "../../orchestration/ui/OrchestrationPreview";
import { REMOVE_DELIVERABLE_EVENT } from "../model/deliverables";
import type { Block } from "../model/session";
import type { TranscriptTurnModel } from "../model/transcriptTurnView";
import { DeliverableCard } from "./DeliverableCard";
import { LaunchedSessions } from "./LaunchedSessions";
import type { TranscriptTurnView } from "./TranscriptTurn";
import { TurnDuration } from "./TranscriptTurnStatus";

type Props = {
  model: TranscriptTurnModel;
  turn: Block[];
  view: TranscriptTurnView;
};

/** What follows the answer: results, launches, artifacts and turn actions. */
export function TranscriptTurnFooter({ model, turn, view }: Props) {
  const {
    busy,
    onOpenSession,
    launchedSessions,
    openSessionId,
    latestTurnAccessory,
    parked = false,
    onSaveNote,
    onShowWork,
    activeWorkTurnId,
    onSecondOpinion,
    onHandoff,
    hideTurnMetrics = false,
    onOpenArtifact,
  } = view.props;

  return (
    <>
      {model.settled &&
        model.proposals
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
      {model.settled && model.launchCards.atEnd.length > 0 ? (
        <LaunchedSessions
          launches={model.launchCards.atEnd}
          turnId={model.turnId}
          turn={turn}
          launchedSessions={launchedSessions}
          openSessionId={openSessionId}
          onOpenSession={onOpenSession}
          spacing={model.artifacts.length > 0 ? "pb-1" : "pb-3"}
        />
      ) : null}
      {model.settled && model.deliverables.length > 0 ? (
        <div
          data-deliverable-results
          className="flex flex-col gap-2 px-4 pt-1 pb-3"
        >
          {model.deliverables.map((file) => (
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
      {model.settled && model.artifacts.length > 0 ? (
        <div
          data-artifact-results
          className="flex flex-col gap-2 px-4 pt-1 pb-3"
        >
          {model.artifacts.map((card) => (
            <ArtifactCard key={card.id} card={card} onOpen={onOpenArtifact} />
          ))}
        </div>
      ) : null}
      {/* The accessory keeps the pane's props, which go stale once parked. */}
      {model.isLastTurn && latestTurnAccessory && !parked
        ? latestTurnAccessory
        : null}
      {model.settled &&
      !model.reactedOnly &&
      (model.durationMs != null ||
        model.standaloneReply ||
        (model.inlineWork && model.firstWork >= 0) ||
        model.interrupted ||
        !!model.copyText) ? (
        <TurnDuration
          turnId={model.turnId}
          revealOnHover={model.inlineWork}
          elapsedMs={model.durationMs ?? null}
          label={model.durationLabel}
          metrics={hideTurnMetrics ? undefined : model.userBlock?.turnMetrics}
          interrupted={model.interrupted}
          labelHidden={model.showFoldLine}
          modelName={model.turnModelName}
          completedAt={model.completedAt}
          copyText={model.copyText}
          onSaveNote={onSaveNote}
          onShowWork={
            model.inlineWork && onShowWork
              ? () => onShowWork(model.turnId, turn)
              : undefined
          }
          workExpanded={activeWorkTurnId === model.turnId}
          harness={model.turnHarness}
          fromHarness={model.turnHarness}
          fromModel={model.turnModel?.id}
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
    </>
  );
}
