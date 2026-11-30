import { sessionComposerProps } from "./composerProps";
import { SessionBtwSurface } from "./SessionBtwSurface";
import { SessionComposerDock } from "./SessionComposerDock";
import { SessionTranscriptSurface } from "./SessionTranscriptSurface";
import { useSessionBodyActions } from "./useSessionBodyActions";
import type { SessionBodyProps } from "./sessionBodyProps";

export type { SessionBodyProps } from "./sessionBodyProps";

export function SessionBody({
  session,
  layout,
  transcript,
  composer,
  actions,
}: SessionBodyProps) {
  const body = useSessionBodyActions({
    session,
    actions,
    agent: transcript.agent,
    transcriptScope: transcript.scope.current,
    transcriptScroller: transcript.scroller,
  });
  const composerProps = sessionComposerProps({
    session,
    layout,
    transcript,
    composer,
    actions,
    chooseModel: body.chooseModel,
    replyQuestion: body.replyQuestion,
  });

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <SessionTranscriptSurface
          session={session}
          layout={layout}
          transcript={transcript}
          actions={actions}
          focusPane={body.focusPane}
          approve={body.approve}
          openPlan={body.openPlan}
          buildPlan={body.buildPlan}
          latestPlanId={body.latestPlanId}
          latestTaskBlockId={body.taskList?.blockId}
          composerProps={composerProps}
          centeredRef={composer.dockMotion.centeredRef}
        />
        {layout.dockComposer ? (
          <SessionComposerDock
            session={session}
            layout={layout}
            workCwd={transcript.workCwd}
            composer={composer}
            actions={actions}
            agent={transcript.agent}
            taskList={body.taskList}
            showTaskDock={body.showTaskDock}
            composerProps={composerProps}
          />
        ) : null}
        <SessionBtwSurface
          btw={composer.btw}
          workCwd={transcript.workCwd}
          visible={layout.visible}
          dockMotion={composer.dockMotion}
          onSaveNote={transcript.onSaveNote}
          onOpenFile={actions.onOpenFile}
          onOpenDiff={actions.onOpenDiff}
        />
      </div>
    </div>
  );
}
