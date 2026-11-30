import type { ReactNode } from "react";

import type { Translate } from "../../../shared/lib/locale";
import type { MonoLook } from "../../monos/model/mono";
import type { Block } from "../model/session";
import type {
  TranscriptFoldTitle,
  TranscriptTurnModel,
} from "../model/transcriptTurnView";
import { workKind } from "../model/transcriptActivity";
import { MonoTurnHeader } from "./MonoTurnHeader";
import { LiveFoldTitle, TurnRow, WorkFoldLine } from "./TranscriptChrome";
import { formatWorkingDuration } from "./TranscriptTurnStatus";

/** The single status row that speaks for a turn, live or settled. */
export function renderTranscriptTurnHeader({
  model,
  turn,
  t,
  agentMascot,
  activeWorkTurnId,
  onShowWork,
  toggleWork,
}: {
  model: TranscriptTurnModel;
  turn: Block[];
  t: Translate;
  agentMascot?: Pick<MonoLook, "mascot" | "color">;
  activeWorkTurnId?: string;
  onShowWork?: (turnId: string, blocks: Block[]) => void;
  toggleWork: (turnId: string, currentlyOpen: boolean) => void;
}): ReactNode {
  const title = renderFoldTitle(model.foldTitle, t);
  const shownTitle: ReactNode = model.interrupted ? (
    <>
      {title} <span>{t("session.interrupt.suffix")}</span>
    </>
  ) : (
    title
  );

  return (
    <TurnRow key="work-fold" folded={!model.showFoldLine}>
      {model.inlineWork ? (
        <MonoTurnHeader
          blocks={turn}
          title={shownTitle}
          name={model.turnModelName}
          harness={model.turnHarness}
          agentMascot={agentMascot}
          active={!model.settled}
          live={model.live}
          waitingForAnswers={model.pendingQuestion}
          backgroundTasks={model.background}
          onShowWork={
            onShowWork ? () => onShowWork(model.turnId, turn) : undefined
          }
          workExpanded={activeWorkTurnId === model.turnId}
          searchCurrent={model.monoHeaderSearchCurrent}
        />
      ) : (
        <WorkFoldLine
          title={shownTitle}
          kind={workKind(model.summarizedWork)}
          harness={model.turnHarness}
          agentMascot={agentMascot}
          live={model.live}
          working={model.workAnimating}
          expandable={!!model.fold}
          open={model.workOpen && !!model.fold}
          onToggle={() => toggleWork(model.turnId, model.workOpen)}
        />
      )}
    </TurnRow>
  );
}

function renderFoldTitle(title: TranscriptFoldTitle, t: Translate): ReactNode {
  switch (title.kind) {
    case "agent":
      return title.name;
    case "live":
      return (
        <LiveFoldTitle
          startedAt={title.startedAt}
          paused={title.paused}
          waitingLabel={title.waitingLabel}
          background={title.background}
          modelName={title.modelName}
        />
      );
    case "signed":
      // A Mono signs its settled turns with just its mascot and name.
      return <span className="font-medium text-content/80">{title.name}</span>;
    case "duration":
      return formatWorkingDuration(title.durationMs, title.modelName, true, t);
    case "inline":
      return title.name;
    case "summary":
      return title.text;
  }
}
