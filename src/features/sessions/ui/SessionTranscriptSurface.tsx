import type { ComponentProps, RefObject } from "react";

import type { ApprovalDecision } from "../../../integrations/harness";
import { markLinkedSessionUpdateSeen } from "../../inbox/model/linkedSessionSeen";
import { LinkedWorkItemUpdateNotice } from "../../inbox/ui/LinkedWorkItemUpdateNotice";
import type { PlanBuildTarget, Session } from "../model/session";
import type { Composer } from "./Composer";
import { SessionFindBar } from "./SessionFindBar";
import { SessionJumpToBottom } from "./SessionJumpToBottom";
import { SessionOutline } from "./SessionOutline";
import { SessionTranscriptEmpty } from "./SessionTranscriptEmpty";
import { SessionTranscriptLoading } from "./SessionTranscriptLoading";
import { SessionTranscriptView } from "./SessionTranscriptView";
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
      {layout.remoteSessionLoading ? (
        <SessionTranscriptLoading />
      ) : layout.isEmpty ? (
        <SessionTranscriptEmpty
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
          <SessionTranscriptView
            session={session}
            layout={layout}
            transcript={transcript}
            actions={actions}
            focusPane={focusPane}
            approve={approve}
            openPlan={openPlan}
            buildPlan={buildPlan}
            latestPlanId={latestPlanId}
            latestTaskBlockId={latestTaskBlockId}
          />
          <SessionFindBar
            session={session}
            visible={layout.visible}
            focused={layout.focused}
            onNavigate={transcript.navigateBlock}
            onSearch={mono.search}
          />
          <SessionOutline
            blocks={session.blocks}
            agent={agent}
            scope={transcript.scope}
            scroller={transcript.scroller}
            visible={layout.visible}
            revealBlock={transcript.revealBlock}
          />
          <SessionJumpToBottom
            visibility={transcript.jumpVisibility}
            viewingOlderPage={mono.viewingOlderPage}
            showLatest={mono.latest}
            jumpToBottomRef={transcript.jumpToBottomRef}
          />
        </>
      )}
    </div>
  );
}
