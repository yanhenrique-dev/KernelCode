import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";

import { useLocale } from "../../../shared/lib/locale";
import {
  orchestrationCheckoutCwd,
  orchestrator,
  sameCheckout,
} from "../../orchestration/model/orchestration";
import { sessionEditPaths } from "../model/checkpointEdits";
import { looksLikeProject } from "../../projects/model/recents";
import {
  sessionDisplayTitle,
  sessionDraftBlock,
  sessionWorkCwd,
  type Attachment,
  type Session,
} from "../model/session";
import { composerDocks } from "../model/composerDock";
import {
  monoForSession,
  monoLook,
  monosSnapshot,
  subscribeMonos,
} from "../../monos/model/mono";
import { monoMessageDeliveries } from "../../monos/model/monoMessaging";
import {
  getComposerDraft,
  getComposerDraftAttachments,
} from "../model/draftCache";
import { canEditLastTurn, lastTurnRecall } from "../model/editLastTurn";
import {
  loadProjectChatBackgroundSettings,
  projectChatBackgroundImageRevision,
  projectChatBackgroundRevision,
  subscribeProjectChatBackground,
} from "../../projects/model/projectChatBackground";
import { useProjectBackgroundEffect } from "../../projects/ui/useProjectBackgroundEffect";
import { monoChatBackground } from "../../monos/model/monoBackground";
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
import { projectKey } from "../../../shared/lib/paths";
import { logError } from "../../../shared/lib/log";

type Input = {
  session: Session;
  visible: boolean;
  remoteSession: boolean;
  remoteSessionLoading: boolean;
  viewingOlderPage: boolean;
};

/** Title, transcript metadata, background and welcome state for one pane. */
export function useSessionPaneView({
  session,
  visible,
  remoteSession,
  remoteSessionLoading,
  viewingOlderPage,
}: Input) {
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
  // A Mono's chat is a running conversation; what was said stays said.
  const editLastTurnSupported =
    !remoteSession && !monoForSession(session.id) && canEditLastTurn(session);
  const turnRecall = editLastTurnSupported ? lastTurnRecall(session) : null;
  const draftBlock = sessionDraftBlock(session);
  const recallLastTurnRef = useRef<(() => void) | null>(null);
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
  const paneMotion = projectBackground?.motion ?? loadChatBackgroundMotion();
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
    if (!remoteSession && !session.inboxAsk && !session.worktreeRemoved)
      void orchestrator.hydrate(session.id).catch(logError);
  }, [remoteSession, session.id, session.inboxAsk, session.worktreeRemoved]);
  const reviewHidden =
    remoteSession ||
    !!session.inboxAsk ||
    !!session.worktreeRemoved ||
    viewingOlderPage ||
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
  const draftRef = useRef<string | undefined>(getComposerDraft(session.id));
  const draftAttachmentsRef = useRef<Attachment[] | undefined>(
    getComposerDraftAttachments(session.id),
  );

  return {
    orchestrationRuns,
    managed,
    title,
    isEmpty,
    editedPaths,
    messageDeliveries,
    editLastTurnSupported,
    turnRecall,
    draftBlock,
    recallLastTurnRef,
    agent,
    projectBackground,
    projectBackgroundStyle,
    paneMotion,
    globalBackgroundPath,
    globalBackgroundEffect,
    editingLastTurn,
    setEditingLastTurn,
    modelWelcome,
    dismissModelWelcome,
    showModelWelcome,
    reviewHidden,
    showDeckProjectPicker,
    dockComposer,
    draftRef,
    draftAttachmentsRef,
  };
}

export type SessionPaneView = ReturnType<typeof useSessionPaneView>;
