import { useLocale } from "../../../shared/lib/locale";
import { useSessionSnapshot } from "../model/sessionStateStore";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { Worktree } from "../../source-control/model/worktrees";
import {
  orchestrationCheckoutCwd,
  orchestrator,
  sameCheckout,
} from "../../orchestration/model/orchestration";
import { sessionEditPaths } from "../model/checkpointEdits";
import {
  type ApprovalDecision,
  type UserQuestionReply,
} from "../../../integrations/harness";
import {
  looksLikeProject,
  type RecentProject,
} from "../../projects/model/recents";
import {
  sessionDisplayTitle,
  sessionDraftBlock,
  sessionWorkCwd,
  type Attachment,
  type Block,
  type HarnessId,
  type LinkedWorkItem,
  type ModelTarget,
  type PlanBuildTarget,
  type RuntimeMode,
  type Session,
  type WorkspaceMode,
  type ComposerTurnOptions,
} from "../model/session";
import { sessionHasBtwThreads, supportsBtwHarness } from "../model/btw";
import { useBtwConversation } from "./BtwSheet";
import { reanchorTranscriptOffset } from "./transcriptViewport";
import type { TranscriptPool } from "./TranscriptPool";
import { useTranscriptJumpVisibility } from "./TranscriptJumpToBottom";
import {
  clearTranscriptJump,
  peekTranscriptJump,
  subscribeTranscriptJump,
} from "../model/transcriptJump";
import {
  monoForSession,
  monoLook,
  monosSnapshot,
  subscribeMonos,
} from "../../monos/model/mono";
import type { LaunchedSessionView } from "../../monos/model/monoSpawnedSessions";
import { monoMessageDeliveries } from "../../monos/model/monoMessaging";
import { useMonoTranscript } from "../../monos/hooks/useMonoTranscript";
import { composerDocks } from "../model/composerDock";
import { useComposerDockMotion } from "./useComposerDockMotion";
import {
  acknowledgeQuoteRequest,
  ADD_TO_CHAT_EVENT,
  type AddToChatRequest,
  type QuoteRequest,
} from "../model/quoteDraft";
import { createNote, noteTitle } from "../../notes/data/notes";
import {
  loadNotesEnabled,
  subscribeNotesEnabled,
} from "../../settings/model/settings";
import {
  getComposerDraft,
  getComposerDraftAttachments,
} from "../model/draftCache";
import { AstraWelcome } from "./AstraWelcome";
import { OpusWelcome } from "./OpusWelcome";
import { projectKey } from "../../../shared/lib/paths";
import { canEditLastTurn, lastTurnRecall } from "../model/editLastTurn";
import {
  loadProjectChatBackgroundSettings,
  projectChatBackgroundImageRevision,
  projectChatBackgroundRevision,
  subscribeProjectChatBackground,
} from "../../projects/model/projectChatBackground";
import { useProjectBackgroundEffect } from "../../projects/ui/useProjectBackgroundEffect";
import { monoChatBackground } from "../../monos/model/monoBackground";
import { GradientBlurBackground } from "../../settings/ui/GradientBlurBackground";
import {
  chatBackgroundLayoutRevisionValue,
  loadChatBackgroundMotion,
  loadChatBackgroundPath,
  loadNewThreadBackgroundEffect,
  subscribeChatBackgroundLayout,
  subscribeChatBackgroundPath,
} from "../../settings/model/appearance";
import { cssAdjustPropertiesForEffect } from "../../settings/model/chatBackground/adjust";
import { gradientBlurCssVars } from "../../settings/model/chatBackground/effectParams";
import { backgroundSourceCss } from "../../settings/model/chatBackground/sources";
import {
  BACKGROUND_LAYOUT_DEFAULT,
  chatBackgroundLayoutStyle,
} from "../../settings/model/chatBackground/layout";
import type { SessionFolderTarget } from "../model/sessionFolders";
import type { GoalAction } from "../model/goalCommand";
import { RemoteSession } from "../../connections/ui/RemoteSession";
import { isRemoteProjectPath } from "../../projects/model/recents";
import type { HostSession } from "../../connections/model/protocol";
import { SessionBody } from "./SessionBody";
import { SessionHeader } from "./SessionHeader";

import { logError } from "../../../shared/lib/log";

export type SessionPaneProps = {
  session: Session;
  workspaceSwitchingSessionId?: string;
  reviewUndoLocked?: boolean;
  visible: boolean;
  focused: boolean;
  addToChatTarget?: boolean;
  inSplit: boolean;
  composerFocused: boolean;
  composerFocusToken?: number;
  onShowMonoActivity?: (
    sessionId: string,
    turnId: string,
    blocks: Block[],
  ) => void;
  monoActivityTurnId?: string;
  /** Open a session a Mono's turn launched, in the Mono's sidebar. */
  onOpenMonoSession?: (
    sessionId: string,
    turnId: string,
    blocks: Block[],
    launchedId: string,
  ) => void;
  /** Live status of the sessions this Mono launched, by id. */
  monoLaunchedSessions?: ReadonlyMap<string, LaunchedSessionView>;
  /** The launched session open in the Mono's sidebar. */
  openMonoSessionId?: string;
  /** Shows plan usage by a Mono's composer; off where a footer shows it. */
  monoComposerUsage?: boolean;
  recents: RecentProject[];
  hideProjectPicker?: boolean;
  onFocus: (sessionId: string) => void;
  onClose: (sessionId: string) => void;
  onCwdChange: (sessionId: string, cwd: string) => void;
  onBranchChange: (sessionId: string) => void;
  onWorktreeChange?: (sessionId: string, tree: Worktree) => Promise<void>;
  onRemoteSnapshot?: (shellId: string, snapshot?: HostSession) => void;
  onWorkspaceModeChange: (
    sessionId: string,
    mode: WorkspaceMode,
    base?: string,
  ) => void;
  onWorktreeBaseChange: (sessionId: string, base: string) => void;
  onManageWorktrees?: () => void;
  onModelChange: (sessionId: string, harness: HarnessId, model: string) => void;
  /** Opens Settings on the provider page, from the connection banner. */
  onOpenProviderSettings?: () => void;
  onModelSettingsChange: (
    sessionId: string,
    settings: Record<string, string>,
  ) => void;
  onRuntimeModeChange: (sessionId: string, mode: RuntimeMode) => void;
  onSubmit: (
    sessionId: string,
    text: string,
    attachments: Attachment[],
    options?: ComposerTurnOptions,
  ) => boolean | void;
  onSaveDraft: (
    sessionId: string,
    text: string,
    attachments: Attachment[],
  ) => boolean | void;
  onRemoveDraft: (sessionId: string, draftBlockId: string) => boolean | void;
  onStop: (sessionId: string) => void;
  onCompactContext: (sessionId: string) => boolean;
  onGoalCommand?: (sessionId: string, arg: GoalAction) => void;
  onPlaceSessionInFolder: (
    sessionId: string,
    target: SessionFolderTarget,
  ) => void;
  onDeleteQueuedMessage: (sessionId: string, messageId: string) => void;
  onEditQueuedMessage: (
    sessionId: string,
    messageId: string,
    text: string,
  ) => void;
  onQueuedMessageEditingChange: (sessionId: string, messageId?: string) => void;
  onSteerQueuedMessage: (sessionId: string, messageId: string) => void;
  onResumeQueue: (sessionId: string) => void;
  onUsageLimitResume: (sessionId: string) => void;
  onUsageLimitResumeAtReset: (sessionId: string, enabled: boolean) => void;
  onUsageLimitDismiss: (sessionId: string) => void;
  onInboxCardDismiss?: (sessionId: string) => void;
  onLinkedWorkItemUpdateCardDismiss?: (sessionId: string) => void;
  onNoteCardDismiss?: (sessionId: string) => void;
  onOpenArtifact?: (sessionId: string, id: string) => void;
  onOpenLinkedWorkItem?: (item: LinkedWorkItem, sessionId: string) => void;
  onArchiveSession?: (sessionId: string, archived: boolean) => Promise<boolean>;
  onDeleteSession?: (sessionId: string) => Promise<boolean>;
  onApproval: (
    sessionId: string,
    requestId: number,
    decision: ApprovalDecision,
  ) => void;
  onQuestionReply: (
    sessionId: string,
    requestId: number,
    reply: UserQuestionReply,
  ) => void;
  onQuestionInteraction?: (sessionId: string, requestId: number) => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (
    path?: string,
    session?: { sessionId: string; cwd: string },
  ) => void;
  /** Offer committing a settled turn's changes from its review card. */
  onCommitChanges?: (session: { sessionId: string; cwd: string }) => void;
  onOpenPlan: (sessionId: string, blockId: string) => void;
  onBuildPlan: (
    sessionId: string,
    blockId: string,
    target?: PlanBuildTarget,
  ) => void;
  onSecondOpinion?: (
    sessionId: string,
    target: ModelTarget,
    turn: Block[],
  ) => void;
  onHandoff?: (sessionId: string, target: ModelTarget, turn: Block[]) => void;
  onBtwSubmit?: (
    sessionId: string,
    turn: Block[],
    threadId: string,
    messageId: string,
    text: string,
    model?: string,
    modelSettings?: Record<string, string>,
  ) => boolean | void;
  onBtwRetry?: (sessionId: string, turn: Block[], threadId: string) => void;
  onBtwDelete?: (sessionId: string, turn: Block[], threadId: string) => void;
  onBtwStop?: (sessionId: string, turn: Block[], threadId: string) => void;
  onBtwModelChange?: (
    sessionId: string,
    turn: Block[],
    threadId: string,
    model: string,
    modelSettings: Record<string, string>,
  ) => void;
  onNewTerminal: (sessionId: string) => void;

  onPaneDragStart?: (event: ReactPointerEvent<HTMLElement>) => void;
  /** Keeps this transcript mounted after the pane closes. */
  transcriptPool?: TranscriptPool;
};

type Props = SessionPaneProps & {
  /** The session runtime is on another machine. */
  remoteSession?: boolean;
  remoteFeatures?: { attachments: boolean; plan: boolean; draft: boolean };
  /** An opened host conversation whose transcript has not arrived yet. */
  remoteSessionLoading?: boolean;
  remoteSessionStarted?: boolean;
  allowedModelHarnesses?: readonly HarnessId[];
};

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

const LocalSessionPane = memo(function LocalSessionPane({
  remoteSession = false,
  remoteFeatures,
  remoteSessionLoading = false,
  remoteSessionStarted = false,
  allowedModelHarnesses,
  session,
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
  onFocus,
  onClose,
  onCwdChange,
  onBranchChange,
  onWorktreeChange,
  onWorkspaceModeChange,
  onWorktreeBaseChange,
  onManageWorktrees,
  onModelChange,
  onOpenProviderSettings,
  onModelSettingsChange,
  onRuntimeModeChange,
  onSaveDraft,
  onRemoveDraft,
  onSubmit,
  onStop,
  onCompactContext,
  onGoalCommand,
  onPlaceSessionInFolder,
  onDeleteQueuedMessage,
  onEditQueuedMessage,
  onQueuedMessageEditingChange,
  onSteerQueuedMessage,
  onResumeQueue,
  onUsageLimitResume,
  onUsageLimitResumeAtReset,
  onUsageLimitDismiss,
  onInboxCardDismiss,
  onLinkedWorkItemUpdateCardDismiss,
  onNoteCardDismiss,
  onOpenArtifact,
  onOpenLinkedWorkItem,
  onArchiveSession,
  onDeleteSession,
  onApproval,
  onQuestionReply,
  onQuestionInteraction,
  onOpenFile,
  onOpenDiff,
  onCommitChanges,
  onShowMonoActivity,
  monoActivityTurnId,
  onOpenMonoSession,
  monoLaunchedSessions,
  openMonoSessionId,
  monoComposerUsage = true,
  onOpenPlan,
  onBuildPlan,
  onSecondOpinion,
  onHandoff,
  onBtwSubmit,
  onBtwRetry,
  onBtwDelete,
  onBtwStop,
  onBtwModelChange,
  onNewTerminal,
  onPaneDragStart,
  transcriptPool,
}: Props) {
  const { t } = useLocale();
  const orchestrationRuns = useSyncExternalStore(
    orchestrator.subscribe,
    orchestrator.snapshot,
    orchestrator.snapshot,
  );
  const managed = orchestrationRuns.some(
    (run) =>
      (run.status === "active" || run.status === "paused") &&
      sameCheckout(orchestrationCheckoutCwd(run), sessionWorkCwd(session)),
  );
  const title = sessionDisplayTitle(session.title, session.harness, t);
  const isEmpty = session.blocks.length === 0;
  const editedPaths = useMemo(
    () => (session.busy ? undefined : sessionEditPaths(session.blocks)),
    [session.blocks, session.busy],
  );
  const messageDeliveries = useMemo(
    () => monoMessageDeliveries(session),
    [session.queuedMessages, session.queueStatus],
  );
  const recallLastTurnRef = useRef<(() => void) | null>(null);
  const remote = remoteSession;
  // A Mono's chat is a running conversation; what was said stays said.
  const editLastTurnSupported =
    !remote && !monoForSession(session.id) && canEditLastTurn(session);
  const turnRecall = editLastTurnSupported ? lastTurnRecall(session) : null;
  const draftBlock = sessionDraftBlock(session);
  useSyncExternalStore(
    subscribeProjectChatBackground,
    projectChatBackgroundRevision,
    projectChatBackgroundRevision,
  );
  useSyncExternalStore(
    subscribeChatBackgroundLayout,
    chatBackgroundLayoutRevisionValue,
    chatBackgroundLayoutRevisionValue,
  );
  const globalBackgroundPath = useSyncExternalStore(
    subscribeChatBackgroundPath,
    loadChatBackgroundPath,
    loadChatBackgroundPath,
  );
  const globalBackgroundEffect = useSyncExternalStore(
    subscribeChatBackgroundPath,
    loadNewThreadBackgroundEffect,
    loadNewThreadBackgroundEffect,
  );
  // Renames, instructions and mascot picks re-render the agent's look.
  useSyncExternalStore(subscribeMonos, monosSnapshot);
  const mono = monoForSession(session.id);
  const agent = mono ? monoLook(mono) : undefined;
  // A Mono shows only its own background, never the project's or the app's.
  const projectBackground = mono
    ? monoChatBackground(mono.id)
    : loadProjectChatBackgroundSettings(projectKey(session.cwd));
  const projectBackgroundSource = projectBackground?.source ?? null;
  const projectBackgroundPath =
    projectBackgroundSource?.kind === "image"
      ? projectBackgroundSource.path
      : null;
  const projectBackgroundUrl = useProjectBackgroundEffect(
    projectBackgroundPath,
    projectBackground?.effect ?? "none",
    projectChatBackgroundImageRevision(),
    projectBackground?.adjust,
    undefined,
    projectBackground?.effectParams,
  );
  const projectBackgroundCss = backgroundSourceCss(projectBackgroundSource);
  const projectBackgroundStyle = projectBackground
    ? ({
        "--chat-background-image": projectBackgroundUrl
          ? `url(${JSON.stringify(projectBackgroundUrl)})`
          : (projectBackgroundCss ?? "none"),
        ...chatBackgroundLayoutStyle({
          fit: projectBackground.fit ?? BACKGROUND_LAYOUT_DEFAULT.fit,
          zoom: projectBackground.zoom ?? BACKGROUND_LAYOUT_DEFAULT.zoom,
          focal: projectBackground.focal ?? BACKGROUND_LAYOUT_DEFAULT.focal,
          mirror: projectBackground.mirror ?? BACKGROUND_LAYOUT_DEFAULT.mirror,
        }),
        ...cssAdjustPropertiesForEffect(
          projectBackground.effect,
          projectBackground.adjust,
        ),
        ...gradientBlurCssVars(
          projectBackground.effect,
          projectBackground.effectParams,
        ),
        "--chat-background-empty-opacity": String(
          projectBackground.emptyOpacity,
        ),
        "--chat-background-session-opacity": String(
          projectBackground.sessionOpacity,
        ),
      } as CSSProperties)
    : undefined;
  const basePaneStyle = projectBackgroundStyle;
  const paneMotion = projectBackground?.motion ?? loadChatBackgroundMotion();
  const jumpToBottomRef = useRef<(() => void) | null>(null);
  const transcriptScope = useRef<HTMLDivElement>(null);
  const [transcriptScroller, setTranscriptScroller] =
    useState<HTMLDivElement | null>(null);
  const quoteRequestId = useRef(0);
  const jumpVisibility = useTranscriptJumpVisibility();
  const [editingLastTurn, setEditingLastTurn] = useState(false);
  useEffect(() => {
    setEditingLastTurn(false);
  }, [session.id, editLastTurnSupported]);
  const modelWelcomeSequence = useRef(0);
  const [modelWelcome, setModelWelcome] = useState<{
    kind: "astra" | "opus";
    run: number;
  } | null>(null);
  const dismissModelWelcome = useCallback(() => setModelWelcome(null), []);
  const showModelWelcome = useCallback((kind: "astra" | "opus" | null) => {
    setModelWelcome(kind ? { kind, run: ++modelWelcomeSequence.current } : null);
  }, []);
  useEffect(() => {
    if (!visible) setModelWelcome(null);
  }, [visible]);
  // Restore a saved run for this lead; its agents render on the sidebar card.
  useEffect(() => {
    if (!remote && !session.inboxAsk && !session.worktreeRemoved)
      void orchestrator.hydrate(session.id).catch(logError);
  }, [remote, session.id, session.inboxAsk, session.worktreeRemoved]);
  const [quoteRequest, setQuoteRequest] = useState<QuoteRequest>();
  const btw = useBtwConversation({
    available:
      !remote &&
      !isEmpty &&
      !managed &&
      !session.inboxAsk &&
      !session.worktreeRemoved &&
      !!onBtwSubmit &&
      !!onBtwRetry &&
      (supportsBtwHarness(session.harness) ||
        sessionHasBtwThreads(session.blocks)),
    blocks: session.blocks,
    harness: session.harness,
    managed,
    model: session.model,
    modelSettings: session.modelSettings,
    onSubmit: (turn, threadId, messageId, text, model, modelSettings) =>
      onBtwSubmit?.(
        session.id,
        turn,
        threadId,
        messageId,
        text,
        model,
        modelSettings,
      ),
    onRetry: (turn, threadId) => onBtwRetry?.(session.id, turn, threadId),
    onDelete: (turn, threadId) => onBtwDelete?.(session.id, turn, threadId),
    onStop: (turn, threadId) => onBtwStop?.(session.id, turn, threadId),
    onModelChange: (turn, threadId, model, modelSettings) =>
      onBtwModelChange?.(session.id, turn, threadId, model, modelSettings),
  });
  const onJumpToBottomReady = useCallback((jump: () => void) => {
    jumpToBottomRef.current = jump;
  }, []);
  const monoTranscript = useMonoTranscript(
    session,
    !!monoForSession(session.id),
  );
  const revealBlockRef = useRef<((blockId: string) => boolean) | null>(null);
  const onRevealReady = useCallback((reveal: (blockId: string) => boolean) => {
    revealBlockRef.current = reveal;
  }, []);
  const revealBlock = useCallback(
    (blockId: string) => revealBlockRef.current?.(blockId) ?? false,
    [],
  );
  const navigateBlockRef = useRef<
    ((blockId: string | null, query?: string) => boolean) | null
  >(null);
  const [navigatorReady, setNavigatorReady] = useState(false);
  const onNavigateReady = useCallback(
    (navigate: (blockId: string | null, query?: string) => boolean) => {
      navigateBlockRef.current = navigate;
      setNavigatorReady(true);
    },
    [],
  );
  const navigateBlock = useCallback(
    async (blockId: string | null, query?: string) => {
      if (navigateBlockRef.current?.(blockId, query)) return true;
      if (!blockId) return false;
      if (!(await monoTranscript.reveal(blockId))) return false;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      return navigateBlockRef.current?.(blockId, query) ?? false;
    },
    [monoTranscript.reveal],
  );
  const jumpRequest = useSyncExternalStore(
    subscribeTranscriptJump,
    () => peekTranscriptJump(session.id),
    () => null,
  );
  useEffect(() => {
    if (!visible || !navigatorReady || !jumpRequest) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      void navigateBlock(jumpRequest.blockId, jumpRequest.query)
        .then((found) => {
          if (found && !cancelled)
            clearTranscriptJump(session.id, jumpRequest.token);
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [visible, navigatorReady, jumpRequest, navigateBlock, session.id]);
  const addSelectionToChat = useCallback(
    (text: string, mode?: QuoteRequest["mode"]) => {
      quoteRequestId.current += 1;
      setQuoteRequest({ id: quoteRequestId.current, text, mode });
    },
    [],
  );
  const acknowledgeQuote = useCallback((handledId: number) => {
    setQuoteRequest((current) => acknowledgeQuoteRequest(current, handledId));
  }, []);
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
    () => true,
  );
  const saveNote = useCallback(
    async (text: string) => {
      const sessionTitle = sessionDisplayTitle(
        session.title,
        session.harness,
        t,
      );
      await createNote({
        title:
          sessionTitle && sessionTitle !== "New session"
            ? sessionTitle
            : noteTitle(text),
        body: text,
        sourceSessionId: session.id,
        sourceCwd: session.cwd,
      });
    },
    [session.cwd, session.harness, session.id, session.title],
  );
  const saveSelectionNote = useCallback(
    async (text: string) => {
      await createNote({
        title: noteTitle(text),
        body: text,
        sourceSessionId: session.id,
        sourceCwd: session.cwd,
      });
    },
    [session.cwd, session.id],
  );

  useEffect(() => {
    if (!addToChatTarget) return;
    const onAdd = (event: Event) => {
      const detail = (event as CustomEvent<AddToChatRequest>).detail;
      if (!detail?.text) return;
      addSelectionToChat(detail.text, detail.mode);
    };
    window.addEventListener(ADD_TO_CHAT_EVENT, onAdd);
    return () => window.removeEventListener(ADD_TO_CHAT_EVENT, onAdd);
  }, [addSelectionToChat, addToChatTarget]);
  const workCwd = sessionWorkCwd(session);
  const reviewHidden =
    remote ||
    !!session.inboxAsk ||
    !!session.worktreeRemoved ||
    monoTranscript.viewingOlderPage ||
    !!draftBlock;
  const showDeckProjectPicker = isEmpty && !looksLikeProject(session.cwd);
  // The agent's input sits at the bottom, like a chat; a side pane opening
  // does not dock an empty session (see composerDocks for why).
  const dockComposer = composerDocks({
    remoteSessionLoading,
    draftBlock: !!draftBlock,
    isEmpty,
    inboxAsk: !!session.inboxAsk,
    agent: !!agent,
  });
  const composerDockMotion = useComposerDockMotion(dockComposer);
  // The composer sits under the transcript: when a strip or a card makes it
  // taller, the transcript loses that bottom edge and the lines the reader
  // could see hide behind it. Ride the scroll along with the composer's
  // growth and hand the edge back when it shrinks. A scroll already resting
  // at the end stays put: the offset lands on the new bottom either way.
  useLayoutEffect(() => {
    if (!dockComposer || agent) return;
    const composer = composerDockMotion.dockedRef.current;
    if (!composer) return;
    const scroller = transcriptScroller;
    if (!scroller) return;
    let lastHeight: number | null = null;
    // The offset the ride left the reader at. On the way back the scrollport
    // grows first and the browser clamps the parked offset to the new, lower
    // max before this observer runs; riding from that clamped value would
    // hand back more than was taken. A user scroll drops the parked offset.
    let parkedOffset: number | null = null;
    const onScroll = () => {
      const last = scroller.scrollTop;
      // The browser clamping to the new max on a shrink also fires a scroll
      // event; reading exactly the max is that clamp (or a pinned reader),
      // not a need to drop the parked offset.
      if (
        parkedOffset != null &&
        last !== parkedOffset &&
        last !== scroller.scrollHeight - scroller.clientHeight
      ) {
        parkedOffset = null;
      }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const onResize = () => {
      const height = composer.clientHeight;
      const previous = lastHeight;
      lastHeight = height;
      if (previous == null || previous === height) return;
      // The end of the transcript re-anchors itself; only a reader parked
      // above the end needs the ride. Pinned lands on the new bottom either
      // way, so the math stays inert for it.
      if (!scroller.isConnected) return;
      // A reader at the end is the transcript's own job. Its resize observer
      // re-pins before this one runs, and riding from a parked offset here
      // would leave the view a composer-height above the new bottom.
      const atEnd =
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 1;
      if (atEnd) {
        parkedOffset = null;
        return;
      }
      // Positive delta: the composer grew into the transcript, so the reader
      // rides down by exactly the height the scrollport lost.
      const delta = height - previous;
      const before = parkedOffset ?? scroller.scrollTop;
      const after = reanchorTranscriptOffset(
        before,
        scroller.scrollHeight - scroller.clientHeight,
        delta,
      );
      if (after !== before) scroller.scrollTop = after;
      parkedOffset = after;
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(composer);
    onResize();
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [
    dockComposer,
    agent,
    composerDockMotion.dockedRef,
    transcriptScroller,
    session.id,
  ]);
  const draftRef = useRef<string | undefined>(getComposerDraft(session.id));
  const draftAttachmentsRef = useRef<Attachment[] | undefined>(
    getComposerDraftAttachments(session.id),
  );

  return (
    <div
      data-session-drop={session.id}
      data-session-empty={isEmpty}
      data-project-chat-background={!!projectBackground}
      data-project-background-effect={projectBackground?.effect}
      data-project-background-scope={projectBackground?.scope}
      data-chat-bg-motion={paneMotion.kind}
      data-chat-bg-pause={String(paneMotion.pauseWhenUnfocused)}
      style={basePaneStyle}
      className={`${
        agent && !projectBackground ? "" : "chat-pane-background "
      }relative isolate flex h-full min-h-0 min-w-0 flex-1 flex-col`}
      onMouseDown={() => onFocus(session.id)}
    >
      <div className="chat-background-layer" aria-hidden>
        <div className="chat-background-adjust" />
      </div>
      {projectBackground?.effect === "gradient-blur" ||
      (!agent &&
        !projectBackground &&
        globalBackgroundPath &&
        globalBackgroundEffect === "gradient-blur") ? (
        <GradientBlurBackground />
      ) : null}
      {modelWelcome && visible ? (
        modelWelcome.kind === "astra" ? (
          <AstraWelcome key={modelWelcome.run} onDone={dismissModelWelcome} />
        ) : (
          <OpusWelcome key={modelWelcome.run} onDone={dismissModelWelcome} />
        )
      ) : null}
      <SessionHeader
        session={{ id: session.id, title }}
        layout={{ inSplit, focused }}
        actions={{ onClose, onPaneDragStart }}
      />
      <SessionBody
        session={session}
        layout={{
          visible,
          focused,
          composerFocused,
          composerFocusToken,
          isEmpty,
          dockComposer,
          remoteSession,
          remoteSessionLoading,
          remoteSessionStarted,
          managed,
          showDeckProjectPicker,
          reviewHidden,
          editingLastTurn,
          editLastTurnSupported,
          monoComposerUsage,
        }}
        transcript={{
          agent,
          mono: monoTranscript,
          messageDeliveries,
          workCwd,
          editedPaths,
          reviewUndoLocked,
          orchestrationRuns,
          draftBlock,
          jumpVisibility,
          scope: transcriptScope,
          scroller: transcriptScroller,
          setScroller: setTranscriptScroller,
          jumpToBottomRef,
          recallLastTurnRef,
          navigateBlock,
          revealBlock,
          turnRecall,
          onSaveNote: notesEnabled ? saveNote : undefined,
          onSaveSelectionNote: notesEnabled ? saveSelectionNote : undefined,
          pool: transcriptPool,
          hasChatBackground: Boolean(projectBackground || globalBackgroundPath),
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
          quoteRequest,
          btw,
          draftRef,
          draftAttachmentsRef,
          dockMotion: composerDockMotion,
        }}
        actions={{
          onFocus, onCwdChange,
          onBranchChange, onWorktreeChange,
          onWorkspaceModeChange, onWorktreeBaseChange,
          onManageWorktrees, onModelChange,
          onOpenProviderSettings,
          onModelSettingsChange, onRuntimeModeChange,
          onSubmit, onSaveDraft,
          onRemoveDraft, onStop,
          onCompactContext, onGoalCommand, onPlaceSessionInFolder,
          onDeleteQueuedMessage, onEditQueuedMessage,
          onQueuedMessageEditingChange, onSteerQueuedMessage,
          onResumeQueue, onUsageLimitResume,
          onUsageLimitResumeAtReset, onUsageLimitDismiss,
          onInboxCardDismiss, onLinkedWorkItemUpdateCardDismiss,
          onNoteCardDismiss, onOpenArtifact,
          onOpenLinkedWorkItem, onArchiveSession,
          onDeleteSession, onApproval,
          onQuestionReply, onQuestionInteraction,
          onOpenFile, onOpenDiff,
          onCommitChanges, onShowMonoActivity,
          onOpenMonoSession, onOpenPlan,
          onBuildPlan, onSecondOpinion,
          onHandoff, onNewTerminal,
          onAddToChat: addSelectionToChat, onQuoteConsumed: acknowledgeQuote,
          onModelWelcome: showModelWelcome,
          onEditingLastTurnChange: setEditingLastTurn,
          onJumpToBottomReady, onRevealReady, onNavigateReady,
        }}
      />
    </div>
  );
});
