import type { ComponentProps, RefObject } from "react";

import type { ApprovalDecision } from "../../../integrations/harness";
import { markLinkedSessionUpdateSeen } from "../../inbox/model/linkedSessionSeen";
import { LinkedWorkItemUpdateNotice } from "../../inbox/ui/LinkedWorkItemUpdateNotice";
import { MONO_PAGE_TURNS } from "../data/sessionStore";
import { monoPendingTranscriptBlocks } from "../../monos/model/monoMessaging";
import { useMessageOutline } from "../../settings/model/displayPrefs";
import {
  sessionHasOpenWork,
  type PlanBuildTarget,
  type Session,
} from "../model/session";
import { AgentTranscript } from "./AgentTranscript";
import { Composer } from "./Composer";
import { PooledTranscript } from "./TranscriptPool";
import { PromptOutline } from "./PromptOutline";
import { SessionReview } from "./SessionReview";
import { TranscriptJumpToBottom } from "./TranscriptJumpToBottom";
import { TranscriptFind } from "./TranscriptFind";
import { ShellHistoryScope } from "./useSessionShellHistory";
import { SessionEmptySurface } from "./SessionEmptySurface";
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
  composerProps: ComponentProps<typeof Composer>;
  centeredRef: RefObject<HTMLDivElement | null>;
};

/**
 * The transcript column: linked-item notice, empty/loading states, the
 * conversation itself, find, outline and the jump-to-bottom button.
 */
export function SessionTranscriptSurface({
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
  composerProps,
  centeredRef,
}: Props) {
  const showOutline = useMessageOutline();
  const { agent, mono } = transcript;

  return (
    <div
      ref={transcript.scope}
      className={`relative min-h-0 flex-1${
        layout.dockComposer && !agent ? " transcript-composer-fade" : ""
      }`}
    >
      {layout.visible && layout.focused && !session.inboxAsk ? (
        <LinkedWorkItemUpdateNotice
          sessionId={session.id}
          card={session.linkedWorkItemUpdateCard}
          onAcknowledge={() => {
            const updatedAt = session.linkedWorkItemUpdateCard?.updatedAt;
            if (updatedAt != null) {
              markLinkedSessionUpdateSeen(session.id, updatedAt);
            }
          }}
          onDismiss={() =>
            actions.onLinkedWorkItemUpdateCardDismiss?.(session.id)
          }
          onOpenDiscussion={() => {
            if (session.linkedWorkItem) {
              actions.onOpenLinkedWorkItem?.(session.linkedWorkItem, session.id);
            }
          }}
          onAddToChat={(text) => actions.onAddToChat(text, "plain")}
          onArchiveSession={
            actions.onArchiveSession
              ? () => actions.onArchiveSession!(session.id, true)
              : undefined
          }
          onDeleteSession={
            actions.onDeleteSession
              ? () => actions.onDeleteSession!(session.id)
              : undefined
          }
        />
      ) : null}
      {layout.remoteSessionLoading ? null : layout.isEmpty ? (
        <SessionEmptySurface
          session={session}
          agent={agent}
          hasChatBackground={transcript.hasChatBackground}
          dockComposer={layout.dockComposer}
          composerProps={composerProps}
          centeredRef={centeredRef}
          onOpenProviderSettings={actions.onOpenProviderSettings}
        />
      ) : (
        <>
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
                onReturnToLatest={
                  mono.viewingOlderPage ? mono.latest : undefined
                }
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
                messageDeliveries={
                  agent ? transcript.messageDeliveries : undefined
                }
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
                            (run.status === "active" ||
                              run.status === "paused") &&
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
          {!session.inboxAsk ? (
            <TranscriptFind
              blocks={session.blocks}
              visible={layout.visible}
              focused={layout.focused}
              onNavigate={transcript.navigateBlock}
              onSearch={mono.search}
              side={
                session.linkedWorkItemUpdateCard &&
                session.linkedWorkItemUpdateCard.status !== "loading"
                  ? "left"
                  : "right"
              }
            />
          ) : null}
          {/* One mark per message would crowd a Mono's endless chat. */}
          {agent || !showOutline ? null : (
            <PromptOutline
              blocks={session.blocks}
              scope={transcript.scope}
              scroller={transcript.scroller}
              visible={layout.visible}
              revealBlock={transcript.revealBlock}
            />
          )}
          <TranscriptJumpToBottom
            visibility={transcript.jumpVisibility}
            onJump={() => {
              if (mono.viewingOlderPage) {
                mono.latest();
                requestAnimationFrame(() =>
                  transcript.jumpToBottomRef.current?.(),
                );
              } else transcript.jumpToBottomRef.current?.();
            }}
          />
        </>
      )}
    </div>
  );
}
