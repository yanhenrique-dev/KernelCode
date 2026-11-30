import type { ApprovalDecision } from "../../../integrations/harness";
import { MONO_PAGE_TURNS } from "../data/sessionStore";
import { monoPendingTranscriptBlocks } from "../../monos/model/monoMessaging";
import {
  sessionHasOpenWork,
  type PlanBuildTarget,
  type Session,
} from "../model/session";
import { AgentTranscript } from "./AgentTranscript";
import { PooledTranscript } from "./TranscriptPool";
import { SessionReview } from "./SessionReview";
import { ShellHistoryScope } from "./useSessionShellHistory";
import type {
  SessionBodyActions,
  SessionBodyLayout,
  SessionBodyTranscript,
} from "./sessionBodyProps";

type Props = {
  session: Session;
  layout: SessionBodyLayout;
  transcript: SessionBodyTranscript;
  actions: SessionBodyActions;
  focusPane: () => void;
  approve: (requestId: number, decision: ApprovalDecision) => void;
  openPlan: (blockId: string) => void;
  buildPlan: (blockId: string, target?: PlanBuildTarget) => void;
  latestPlanId?: string;
  latestTaskBlockId?: string;
};

/** The pooled transcript and its turn-level wiring. */
export function SessionTranscriptView({
  session,
  layout,
  transcript,
  actions,
  focusPane,
  approve,
  openPlan,
  buildPlan,
  latestPlanId,
  latestTaskBlockId,
}: Props) {
  const { agent, mono } = transcript;

  return (
    <ShellHistoryScope.Provider
      value={
        session.harness === "opencode" && session.providerSessionId
          ? {
              cwd: session.cwd,
              providerSessionId: session.providerSessionId,
              busy: !!session.busy,
            }
          : null
      }
    >
      <PooledTranscript
        pool={transcript.pool}
        sessionId={session.id}
        onMouseDown={focusPane}
      >
        <AgentTranscript
          blocks={
            agent && !mono.viewingOlderPage
              ? monoPendingTranscriptBlocks(session, mono.blocks)
              : mono.blocks
          }
          sessionId={layout.remoteSession ? undefined : session.id}
          historicalBlockIds={mono.historicalBlockIds}
          initialTurns={agent ? MONO_PAGE_TURNS : undefined}
          pageSize={agent ? MONO_PAGE_TURNS : undefined}
          hasEarlier={mono.hasEarlier}
          loadEarlierOnScroll={!!agent}
          onLoadEarlier={agent ? mono.loadEarlier : undefined}
          onReturnToLatest={mono.viewingOlderPage ? mono.latest : undefined}
          busy={!!session.busy && !mono.viewingOlderPage}
          sessionBusy={!!session.busy}
          visible={layout.visible}
          cwd={transcript.workCwd}
          agentName={agent?.name}
          onOpenArtifact={
            actions.onOpenArtifact
              ? (id) => actions.onOpenArtifact?.(session.id, id)
              : undefined
          }
          agentMascot={agent}
          bottomAligned={!!agent}
          inlineWork={!!agent}
          messageDeliveries={agent ? transcript.messageDeliveries : undefined}
          onRetryMessage={
            agent ? () => actions.onResumeQueue(session.id) : undefined
          }
          onShowWork={
            agent && actions.onShowMonoActivity
              ? (turnId, blocks) =>
                  actions.onShowMonoActivity?.(session.id, turnId, blocks)
              : undefined
          }
          activeWorkTurnId={transcript.activeWorkTurnId}
          onOpenSession={
            agent && actions.onOpenMonoSession
              ? (turnId, blocks, launchedId) =>
                  actions.onOpenMonoSession?.(
                    session.id,
                    turnId,
                    blocks,
                    launchedId,
                  )
              : undefined
          }
          launchedSessions={transcript.launchedSessions}
          openSessionId={transcript.openSessionId}
          // A Mono's turn keeps copy, save as note and the time.
          daySeparators={!!agent}
          hideTurnMetrics={!!agent}
          harness={session.harness}
          model={session.model}
          modelSettings={session.modelSettings}
          pendingQuestion={!!session.pendingQuestion}
          backgroundTasks={session.backgroundTasks}
          onApproval={session.worktreeRemoved ? undefined : approve}
          onAddToChat={actions.onAddToChat}
          onSaveNote={transcript.onSaveNote}
          onSendDraft={
            transcript.draftBlock
              ? (block) =>
                  actions.onSubmit(
                    session.id,
                    block.text,
                    block.attachments ?? [],
                    {
                      draftBlockId: block.id,
                      ...(block.appRequestId
                        ? { appRequestId: block.appRequestId }
                        : {}),
                    },
                  )
              : undefined
          }
          onRemoveDraft={
            transcript.draftBlock
              ? (block) => actions.onRemoveDraft(session.id, block.id)
              : undefined
          }
          onSaveSelectionNote={transcript.onSaveSelectionNote}
          onOpenFile={actions.onOpenFile}
          onOpenDiff={actions.onOpenDiff}
          onOpenPlan={openPlan}
          latestPlanId={latestPlanId}
          latestTaskBlockId={latestTaskBlockId}
          onBuildPlan={session.worktreeRemoved ? undefined : buildPlan}
          planBuildTargets={!layout.remoteSession}
          onSecondOpinion={
            !agent &&
            !session.inboxAsk &&
            !session.worktreeRemoved &&
            actions.onSecondOpinion
              ? (target, turn) =>
                  actions.onSecondOpinion?.(session.id, target, turn)
              : undefined
          }
          onHandoff={
            !agent &&
            !session.inboxAsk &&
            !session.worktreeRemoved &&
            actions.onHandoff
              ? (target, turn) =>
                  actions.onHandoff?.(session.id, target, turn)
              : undefined
          }
          onJumpToBottomChange={transcript.jumpVisibility.setVisible}
          onJumpToBottomReady={actions.onJumpToBottomReady}
          onRevealReady={actions.onRevealReady}
          onNavigateReady={actions.onNavigateReady}
          onScrollerChange={transcript.setScroller}
          editingLastTurn={layout.editingLastTurn}
          onEditLastTurn={
            layout.editLastTurnSupported && !mono.viewingOlderPage
              ? () => {
                  actions.onFocus(session.id);
                  transcript.recallLastTurnRef.current?.();
                }
              : undefined
          }
          latestTurnAccessory={
            layout.reviewHidden || agent ? undefined : (
              <SessionReview
                sessionId={session.id}
                editedPaths={transcript.editedPaths}
                cwd={transcript.workCwd}
                enabled={layout.visible}
                busy={sessionHasOpenWork(session)}
                undoLocked={
                  transcript.reviewUndoLocked ||
                  transcript.orchestrationRuns.some(
                    (run) =>
                      (run.status === "active" || run.status === "paused") &&
                      (run.leadId === session.id ||
                        run.tasks.some(
                          (task) => task.sessionId === session.id,
                        )),
                  )
                }
                onOpenDiff={actions.onOpenDiff}
                onCommit={actions.onCommitChanges}
              />
            )
          }
        />
      </PooledTranscript>
    </ShellHistoryScope.Provider>
  );
}
