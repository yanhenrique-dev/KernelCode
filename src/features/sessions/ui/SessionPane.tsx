import { memo, useRef, useState } from "react";

import { useSessionSnapshot } from "../model/sessionStateStore";
import { isRemoteProjectPath } from "../../projects/model/recents";
import { RemoteSession } from "../../connections/ui/RemoteSession";
import {
  sessionHasBtwThreads,
  supportsBtwHarness,
} from "../model/btw";
import { sessionWorkCwd } from "../model/session";
import { SessionBody } from "./SessionBody";
import { SessionHeader } from "./SessionHeader";
import { useBtwConversation } from "./BtwSheet";
import { useComposerDockMotion } from "./useComposerDockMotion";
import { useComposerDockRide } from "./useComposerDockRide";
import { SessionPaneBackdrop } from "./SessionPaneBackdrop";
import { useSessionPaneNavigation } from "./useSessionPaneNavigation";
import { useSessionPaneView } from "./useSessionPaneView";
import type { SessionBodyActions } from "./sessionBodyProps";
import type {
  SessionPaneProps,
  SessionPaneRenderProps,
} from "./sessionPaneProps";

export type { SessionPaneProps } from "./sessionPaneProps";

export const SessionPane = memo(function SessionPane(input: SessionPaneProps) {
  const session = useSessionSnapshot(input.session, input.visible);
  const props = session === input.session ? input : { ...input, session };
  // Sessions in a project on another machine render this same pane, backed by
  // the host instead of this computer's session runtime.
  if (isRemoteProjectPath(props.session.cwd))
    return (
      <RemoteSession
        shell={props.session}
        visible={props.visible}
        onSnapshot={props.onRemoteSnapshot}
        onOpenFile={props.onOpenFile}
        onOpenDiff={props.onOpenDiff}
        onOpenPlan={props.onOpenPlan}
        render={(remote) => <LocalSessionPane {...props} {...remote} />}
      />
    );
  return <LocalSessionPane {...props} />;
});

const LocalSessionPane = memo(function LocalSessionPane(
  props: SessionPaneRenderProps,
) {
  const {
    session,
    remoteSession = false,
    remoteFeatures,
    remoteSessionLoading = false,
    remoteSessionStarted = false,
    allowedModelHarnesses,
    workspaceSwitchingSessionId,
    reviewUndoLocked = false,
    visible,
    focused,
    addToChatTarget = focused,
    inSplit,
    composerFocused,
    composerFocusToken,
    recents,
    hideProjectPicker,
    monoActivityTurnId,
    monoLaunchedSessions,
    openMonoSessionId,
    monoComposerUsage = true,
    transcriptPool,
  } = props;
  const nav = useSessionPaneNavigation({ session, visible, addToChatTarget });
  const view = useSessionPaneView({
    session,
    visible,
    remoteSession,
    remoteSessionLoading,
    viewingOlderPage: nav.monoTranscript.viewingOlderPage,
  });
  const transcriptScope = useRef<HTMLDivElement>(null);
  const [transcriptScroller, setTranscriptScroller] =
    useState<HTMLDivElement | null>(null);
  const composerDockMotion = useComposerDockMotion(view.dockComposer);
  useComposerDockRide({
    dockComposer: view.dockComposer,
    agent: !!view.agent,
    dockedRef: composerDockMotion.dockedRef,
    scroller: transcriptScroller,
    sessionId: session.id,
  });
  const btw = useBtwConversation({
    available:
      !remoteSession &&
      !view.isEmpty &&
      !view.managed &&
      !session.inboxAsk &&
      !session.worktreeRemoved &&
      !!props.onBtwSubmit &&
      !!props.onBtwRetry &&
      (supportsBtwHarness(session.harness) ||
        sessionHasBtwThreads(session.blocks)),
    blocks: session.blocks,
    harness: session.harness,
    managed: view.managed,
    model: session.model,
    modelSettings: session.modelSettings,
    onSubmit: (turn, threadId, messageId, text, model, modelSettings) =>
      props.onBtwSubmit?.(
        session.id,
        turn,
        threadId,
        messageId,
        text,
        model,
        modelSettings,
      ),
    onRetry: (turn, threadId) =>
      props.onBtwRetry?.(session.id, turn, threadId),
    onDelete: (turn, threadId) =>
      props.onBtwDelete?.(session.id, turn, threadId),
    onStop: (turn, threadId) => props.onBtwStop?.(session.id, turn, threadId),
    onModelChange: (turn, threadId, model, modelSettings) =>
      props.onBtwModelChange?.(
        session.id,
        turn,
        threadId,
        model,
        modelSettings,
      ),
  });
  const workCwd = sessionWorkCwd(session);
  const actions: SessionBodyActions = {
    ...props,
    onAddToChat: nav.onAddToChat,
    onQuoteConsumed: nav.onQuoteConsumed,
    onModelWelcome: view.showModelWelcome,
    onEditingLastTurnChange: view.setEditingLastTurn,
    onJumpToBottomReady: nav.onJumpToBottomReady,
    onRevealReady: nav.onRevealReady,
    onNavigateReady: nav.onNavigateReady,
  };

  return (
    <div
      data-session-drop={session.id}
      data-session-empty={view.isEmpty}
      data-project-chat-background={!!view.projectBackground}
      data-project-background-effect={view.projectBackground?.effect}
      data-project-background-scope={view.projectBackground?.scope}
      data-chat-bg-motion={view.paneMotion.kind}
      data-chat-bg-pause={String(view.paneMotion.pauseWhenUnfocused)}
      style={view.projectBackgroundStyle}
      className={`${
        view.agent && !view.projectBackground ? "" : "chat-pane-background "
      }relative isolate flex h-full min-h-0 min-w-0 flex-1 flex-col`}
      onMouseDown={() => props.onFocus(session.id)}
    >
      <SessionPaneBackdrop
        projectBackground={view.projectBackground}
        agent={view.agent}
        globalBackgroundPath={view.globalBackgroundPath}
        globalBackgroundEffect={view.globalBackgroundEffect}
        modelWelcome={view.modelWelcome}
        visible={visible}
        onDismissWelcome={view.dismissModelWelcome}
      />
      <SessionHeader
        session={{ id: session.id, title: view.title }}
        layout={{ inSplit, focused }}
        actions={{ onClose: props.onClose, onPaneDragStart: props.onPaneDragStart }}
      />
      <SessionBody
        session={session}
        layout={{
          visible,
          focused,
          composerFocused,
          composerFocusToken,
          isEmpty: view.isEmpty,
          dockComposer: view.dockComposer,
          remoteSession,
          remoteSessionLoading,
          remoteSessionStarted,
          managed: view.managed,
          showDeckProjectPicker: view.showDeckProjectPicker,
          reviewHidden: view.reviewHidden,
          editingLastTurn: view.editingLastTurn,
          editLastTurnSupported: view.editLastTurnSupported,
          monoComposerUsage,
        }}
        transcript={{
          agent: view.agent,
          mono: nav.monoTranscript,
          messageDeliveries: view.messageDeliveries,
          workCwd,
          editedPaths: view.editedPaths,
          reviewUndoLocked,
          orchestrationRuns: view.orchestrationRuns,
          draftBlock: view.draftBlock,
          jumpVisibility: nav.jumpVisibility,
          scope: transcriptScope,
          scroller: transcriptScroller,
          setScroller: setTranscriptScroller,
          jumpToBottomRef: nav.jumpToBottomRef,
          recallLastTurnRef: view.recallLastTurnRef,
          navigateBlock: nav.navigateBlock,
          revealBlock: nav.revealBlock,
          turnRecall: view.turnRecall,
          onSaveNote: nav.onSaveNote,
          onSaveSelectionNote: nav.onSaveSelectionNote,
          pool: transcriptPool,
          hasChatBackground: Boolean(
            view.projectBackground || view.globalBackgroundPath,
          ),
          activeWorkTurnId: monoActivityTurnId,
          launchedSessions: monoLaunchedSessions,
          openSessionId: openMonoSessionId,
        }}
        composer={{
          recents,
          hideProjectPicker,
          workspaceSwitchingSessionId,
          remoteFeatures,
          allowedModelHarnesses,
          quoteRequest: nav.quoteRequest,
          btw,
          draftRef: view.draftRef,
          draftAttachmentsRef: view.draftAttachmentsRef,
          dockMotion: composerDockMotion,
        }}
        actions={actions}
      />
    </div>
  );
});
