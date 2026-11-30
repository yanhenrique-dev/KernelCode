import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { resizeComposer } from "../model/composerResize";
import type { ContextUsage } from "../model/contextUsage";
import type { InboxComposerCard } from "../../inbox/model/githubTasks";
import type { HandoffComposerCard } from "../model/handoff";
import type { RecentProject } from "../../projects/model/recents";
import type {
  Attachment,
  HarnessId,
  MessageQueueStatus,
  QueuedMessage,
  UsageLimit,
  RuntimeMode,
  WorkspaceMode,
  ComposerTurnOptions,
} from "../model/session";
import { harnessSupportsAttachments } from "../model/session";
import { composerAttachmentsSupported } from "./composerAttachments";
import type {
  UserQuestionPrompt,
  UserQuestionReply,
} from "../model/userQuestion";
import { isImeComposition } from "../../../shared/lib/keyboard";
import {
  rankSkills,
  hasNativeCommands,
} from "../../skills/model/skills";
import { ComposerRunner } from "./ComposerRunner";
import {
  withGoalCommand,
  type GoalAction,
} from "../model/goalCommand";
import { ComposerAction } from "./ComposerAction";
import { ComposerContextBar } from "./ComposerContextBar";
import { ComposerToolbar } from "./ComposerToolbar";
import { ComposerOverlays } from "./ComposerOverlays";
import { ComposerField } from "./ComposerField";
import { composerSlashItems } from "./composerSlashItems";
import { AttachmentGallery } from "./AttachmentGallery";
import { isWorkspaceModeShortcut } from "../../workspace/ui/WorkspacePicker";
import type { Worktree } from "../../source-control/model/worktrees";
import { InboxMiniCard } from "../../inbox/ui/InboxMiniCard";
import { NoteMiniCard } from "../../notes/ui/NoteMiniCard";
import { MessageQueue } from "./MessageQueue";
import { projectKey } from "../../../shared/lib/paths";
import type { QuoteRequest } from "../model/quoteDraft";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { useProjectBranchesState } from "../../source-control/hooks/useProjectBranches";
import {
  MODEL_CONTROLS_DEFAULT,
  loadComposerRunner,
  loadModelControls,
  subscribeComposerRunner,
  subscribeModelControls,
} from "../../settings/model/settings";
import { resolveTabGroupLogo } from "../../workspace/model/tabGroups";
import type { NoteComposerCard } from "../../notes/data/notes";
import { useComposerSkills } from "./useComposerSkills";
import { UsageLimitNotice } from "./UsageLimitNotice";
import { ModelRepairNotice } from "./ModelRepairNotice";
import { PLAN_COMMAND } from "../model/plan";
import { OPERATOR_COMMAND } from "../model/operatorCommand";
import { ORCHESTRATOR_COMMAND } from "../model/orchestratorCommand";
import { DRAFT_COMMAND } from "../model/draftCommand";
import { consumeBtwPrefix } from "../model/btw";
import { leadingModeCommand, MODE_COMMAND_INDENT } from "./modeCommands";

import {
  consumeSessionFolderCommand,
} from "../model/sessionFolderCommand";
import type {
  SessionFolderTarget,
} from "../model/sessionFolders";
import { useComposerMcp } from "./useComposerMcp";
import { useComposerAttachments } from "./useComposerAttachments";
import { useComposerModes } from "./useComposerModes";
import { useComposerPicks } from "./useComposerPicks";
import { useComposerFocus } from "./useComposerFocus";
import { useComposerHighlight } from "./useComposerHighlight";
import { createComposerKeyDown } from "./composerKeyDown";
import { createComposerPaste } from "./composerPaste";
import { createComposerSubmit } from "./composerSubmit";
import { replaceComposerText } from "./composerTextEdit";
import { useComposerDraft } from "./useComposerDraft";
import { useComposerEditLastTurn } from "./useComposerEditLastTurn";
import { useComposerMentionCatalog } from "./useComposerMentionCatalog";
import { useComposerOverlayState } from "./useComposerOverlayState";
import { useComposerSkillCreation } from "./useComposerSkillCreation";
import type { LastTurnRecall } from "../model/editLastTurn";
import { useComposerAutocorrect } from "../../settings/model/displayPrefs";
import {
  INSET_LAYOUT_DEFAULT,
  loadInsetLayout,
  subscribeInsetLayout,
} from "../../settings/model/appearance";
import { useLocale } from "../../../shared/lib/locale";

// Compatibility bridge for callers importing this action from the composer.
export { ComposerAction } from "./ComposerAction";

type Props = {
  enabled?: boolean;
  focused: boolean;
  /** Bump to force a refocus even when `focused` was already true (e.g. window regains OS focus). */
  focusToken?: number;
  shell?: boolean;
  compact?: boolean;
  placeholder?: string;
  inputAriaLabel?: string;
  disabled?: boolean;
  allowedModelHarnesses?: readonly HarnessId[];
  harness: HarnessId;
  /** Provider-owned plan mode, when the harness persists it across turns. */
  /** Bumped by a plan card's "Request changes": arm Plan and take focus. */
  planAdjustToken?: number;
  model: string;
  modelSettings?: Record<string, string>;
  runtimeMode: RuntimeMode;
  cwd?: string;
  executionCwd: string;
  sessionId?: string;
  branch?: string;
  recents?: RecentProject[];
  hideProjectPicker?: boolean;
  hideBranchPicker?: boolean;
  hideTopBar?: boolean;
  /** Keeps local file mentions, skills, and app modes off for host sessions. */
  remoteSession?: boolean;
  remoteFeatures?: { attachments: boolean; plan: boolean; draft: boolean };
  /** Hosts such as the compact BTW sheet submit text only: refuse files here. */
  allowAttachments?: boolean;
  context?: ContextUsage;
  compacting?: boolean;
  compactSupported?: boolean;
  quoteRequest?: QuoteRequest;
  initialDraft?: string;
  /** Unsent files restored with the session's cached draft. */
  initialAttachments?: Attachment[];
  draftResetToken?: number;
  inboxCard?: InboxComposerCard;
  noteCard?: NoteComposerCard;
  handoffCard?: HandoffComposerCard;
  question?: UserQuestionPrompt;
  busy?: boolean;
  /** Allow typed text to replace Stop with Send while a turn is running. */
  allowBusySubmit?: boolean;
  editLastTurnSupported?: boolean;
  lastTurnRecall?: LastTurnRecall | null;
  queuedMessages?: QueuedMessage[];
  queueStatus?: MessageQueueStatus;
  usageLimit?: UsageLimit;
  hotkeys?: boolean;
  onFocus: () => void;
  onCwdChange: (cwd: string) => void;
  onBranchChange?: () => void;
  onWorktreeChange?: (tree: Worktree) => Promise<void>;
  draftWorkspace?: boolean;
  workspaceMode?: WorkspaceMode;
  worktreeBase?: string;
  onWorkspaceModeChange?: (mode: WorkspaceMode, base?: string) => void;
  onWorktreeBaseChange?: (base: string) => void;
  worktreeRemoved?: boolean;
  onManageWorktrees?: () => void;
  onNewTerminal?: () => void;
  onModelChange: (harness: HarnessId, model: string) => void;
  onModelSettingsChange?: (settings: Record<string, string>) => void;
  onRuntimeModeChange: (mode: RuntimeMode) => void;
  onQuoteRequestConsumed?: (id: number) => void;
  onInboxCardDismiss?: () => void;
  onNoteCardDismiss?: () => void;
  onQuestionReply?: (requestId: number, reply: UserQuestionReply) => void;
  onQuestionInteraction?: (requestId: number) => void;
  onSubmit: (
    text: string,
    attachments: Attachment[],
    options?: ComposerTurnOptions,
  ) => boolean | void;
  /** `draft` opens the side question with the text unsent, for a typed `/btw `. */
  onBtwCommand?: (
    text: string,
    options?: { draft?: boolean },
  ) => boolean | void;
  canSaveDraft?: boolean;
  onSaveDraft?: (text: string, attachments: Attachment[]) => boolean | void;
  onStop?: () => void;
  onCompactContext?: () => boolean;
  /** Goal pause/resume/clear run as native commands, not user turns. */
  onGoalAction?: (action: GoalAction) => void;
  onPlaceInFolder?: (target: SessionFolderTarget) => void;
  onDeleteQueuedMessage?: (messageId: string) => void;
  onEditQueuedMessage?: (messageId: string, text: string) => void;
  onQueuedMessageEditingChange?: (messageId?: string) => void;
  onSteerQueuedMessage?: (messageId: string) => void;
  onResumeQueue?: () => void;
  onUsageLimitResume?: () => void;
  onUsageLimitResumeAtReset?: (enabled: boolean) => void;
  onUsageLimitDismiss?: () => void;
  onOpenFile?: (path: string) => void;
  onDraftChange?: (text: string) => void;
  /** Keeps unsent files alive when the pane unmounts. */
  onDraftAttachmentsChange?: (attachments: Attachment[]) => void;
  onRecallLastTurnReady?: (recall: () => void) => void;
  onEditingLastTurnChange?: (editing: boolean) => void;
  children?: ReactNode;
};

export function Composer({
  enabled = true,
  focused,
  focusToken,
  hotkeys = false,
  shell = false,
  compact = false,
  placeholder,
  inputAriaLabel,
  disabled = false,
  harness,
  planAdjustToken,
  model,
  allowedModelHarnesses,
  modelSettings = {},
  runtimeMode,
  cwd = "~",
  executionCwd,
  sessionId,
  branch,
  recents = [],
  hideProjectPicker = false,
  hideBranchPicker = false,
  hideTopBar = false,
  remoteSession = false,
  remoteFeatures,
  allowAttachments = true,
  context,
  compacting = false,
  compactSupported = false,
  quoteRequest,
  initialDraft,
  initialAttachments,
  draftResetToken,
  inboxCard,
  noteCard,
  handoffCard,
  question,
  busy = false,
  allowBusySubmit = true,
  editLastTurnSupported = false,
  lastTurnRecall = null,
  queuedMessages = [],
  queueStatus,
  usageLimit,
  onFocus,
  onCwdChange,
  onBranchChange,
  onWorktreeChange,
  draftWorkspace = false,
  workspaceMode,
  worktreeBase,
  onWorkspaceModeChange,
  onWorktreeBaseChange,
  worktreeRemoved = false,
  onManageWorktrees,
  onNewTerminal,
  onModelChange,
  onModelSettingsChange,
  onRuntimeModeChange,
  onQuoteRequestConsumed,
  onInboxCardDismiss,
  onBtwCommand,
  onNoteCardDismiss,
  onQuestionReply,
  onQuestionInteraction,
  onSubmit,
  canSaveDraft = false,
  onSaveDraft,
  onStop,
  onCompactContext,
  onGoalAction,
  onPlaceInFolder,
  onDeleteQueuedMessage,
  onEditQueuedMessage,
  onQueuedMessageEditingChange,
  onSteerQueuedMessage,
  onResumeQueue,
  onUsageLimitResume,
  onUsageLimitResumeAtReset,
  onUsageLimitDismiss,
  onOpenFile,
  onDraftChange,
  onDraftAttachmentsChange,
  onRecallLastTurnReady,
  onEditingLastTurnChange,
  children,
}: Props) {
  const { t } = useLocale();
  const ref = useRef<HTMLTextAreaElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const attachmentsRef = useRef<Attachment[]>(initialAttachments ?? []);
  const borrowedAttachmentIdsRef = useRef(new Set<string>());
  const submitLockRef = useRef(false);
  const { branches: draftBranches } = useProjectBranchesState(
    executionCwd,
    draftWorkspace && enabled && !busy,
  );
  const resolvedWorktreeBase =
    worktreeBase && worktreeBase !== "HEAD"
      ? worktreeBase
      : branch || draftBranches?.current || worktreeBase || undefined;
  useEffect(() => {
    if (
      draftWorkspace &&
      workspaceMode === "worktree" &&
      worktreeBase === "HEAD" &&
      draftBranches?.current
    ) {
      onWorktreeBaseChange?.(draftBranches.current);
    }
  }, [
    draftBranches?.current,
    draftWorkspace,
    onWorktreeBaseChange,
    workspaceMode,
    worktreeBase,
  ]);
  const remote = remoteSession;
  // Local indexes (files, skills) must never read a remote session's path.
  const localCwd = remote ? "" : executionCwd;
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const modelControls = useSyncExternalStore(
    subscribeModelControls,
    loadModelControls,
    () => MODEL_CONTROLS_DEFAULT,
  );
  const controlsBeside = modelControls === "beside";
  const runnerEnabled = useSyncExternalStore(
    subscribeComposerRunner,
    loadComposerRunner,
  );
  const autocorrect = useComposerAutocorrect();
  const [runnerLive, setRunnerLive] = useState(
    () => busy && loadComposerRunner(),
  );
  const groupLogos = useTabGroupLogos();
  const projectLogoPath = resolveTabGroupLogo(projectKey(cwd), groupLogos);

  const {
    plusRef,
    plusOpen,
    setPlusOpen,
    slash,
    setSlash,
    slashRef,
    mention,
    setMention,
    mentionRef,
    mentionActive,
    setMentionActive,
    skillActive,
    setSkillActive,
    creatingSkill,
    setCreatingSkill,
    sessionFolderOpen,
    setSessionFolderOpen,
    sessionFolders,
    sessionFolderSelected,
    setSessionFolderSelected,
    createError,
    setCreateError,
    createBusy,
    setCreateBusy,
    skillPickerOpen,
    pickerOpen: overlayPickerOpen,
    syncTokensFromTextarea,
    openSessionFolderPicker,
    resetTransientOverlays,
    resetAfterDraftReset,
  } = useComposerOverlayState({ cwd, harness });

  const {
    draft,
    setDraft,
    mountDraft,
    hasValue,
    syncHasValue,
    draftRevisionRef,
    draftResetCount,
    insertDraftText,
  } = useComposerDraft({
    ref,
    initialDraft,
    draftResetToken,
    onDraftChange,
    quoteRequest,
    onQuoteRequestConsumed,
    attachmentsRef,
    hasInitialAttachments: (initialAttachments?.length ?? 0) > 0,
    hasCard: !!inboxCard || !!noteCard || !!handoffCard,
    enabled,
    setMention,
    onQuoteApplied: resetTransientOverlays,
  });

  const {
    notesEnabled,
    mentionOpen,
    mentionIndex,
    mentionIndexRef,
    rankedFiles,
    mentionLoading,
  } = useComposerMentionCatalog({
    cwd,
    executionCwd,
    enabled,
    remote,
    mention,
    setMentionActive,
  });

  const mcp = useComposerMcp({
    executionCwd,
    harness,
    sessionId,
    textareaRef: ref,
    onInsert: insertDraftText,
  });
  const { openPicker: openMcpPicker, close: closeMcp, clear: clearMcp } = mcp;

  const pickerOpen = overlayPickerOpen || mcp.open;
  const skillCatalog = useComposerSkills({
    harness,
    executionCwd: localCwd,
    sessionId,
    pickerOpen: pickerOpen && !remote,
  });
  const skills = skillCatalog.skills;
  // Goal is an OpenCode server command, not a discovered file skill. Gating the
  // plus item on the async catalog made it appear and disappear between renders.
  const hasGoalSkill = !remote && hasNativeCommands(harness);

  const slashItems = useMemo(
    () =>
      composerSlashItems({
        remote,
        remotePlan: !!remoteFeatures?.plan,
        hideTopBar: !!hideTopBar,
        canSaveDraft: !!(canSaveDraft && onSaveDraft),
        harness,
        skills,
      }),
    [
      canSaveDraft,
      harness,
      hideTopBar,
      onSaveDraft,
      remote,
      remoteFeatures?.plan,
      skills,
    ],
  );
  const skillLimit = hasNativeCommands(harness)
    ? Number.POSITIVE_INFINITY
    : undefined;
  const rankedSkills = rankSkills(slashItems, slash?.query ?? "", skillLimit);
  const attachmentsSupported = composerAttachmentsSupported({
    allowAttachments,
    remote,
    remoteAttachments: !!remoteFeatures?.attachments,
    harnessSupports: harnessSupportsAttachments(),
  });
  const {
    attachments,
    setAttachments,
    pasteError,
    setPasteError,
    duplicateFlag,
    addAttachments,
    removeAttachment,
    rememberAttachmentRead,
    pasteFlightRef,
    pasteGenerationRef,
    fileDrag,
    openAttachmentPicker,
  } = useComposerAttachments({
    harness,
    attachmentsSupported,
    remote,
    initialAttachments,
    attachmentsRef,
    borrowedAttachmentIdsRef,
    draftRevisionRef,
    ref,
    boxRef,
    enabled,
    disabled,
    syncHasValue,
    setPlusOpen,
  });
  attachmentsRef.current = attachments;
  useEffect(() => {
    onDraftAttachmentsChange?.(attachments);
  }, [attachments, onDraftAttachmentsChange]);
  const navigationEmpty =
    draft.length === 0 &&
    attachments.length === 0 &&
    !inboxCard &&
    !noteCard &&
    !handoffCard;
  const skillNames = useMemo(
    () => new Set(slashItems.map((skill) => skill.invocation)),
    [slashItems],
  );
  const leadingMode = leadingModeCommand(draft, skillNames);
  const {
    planSelected,
    operatorSelected,
    orchestrationSelected,
    draftSelected,
    goalSelected,
    setPlanSelected,
    setGoalSelected,
    setOperatorSelected,
    setOrchestrationSelected,
    setDraftSelected,
    operatorActive,
    orchestrationActive,
    draftActive,
    planActive,
    goalActive,
    activateGoal,
    clearLeadingMode,
    togglePlanMode,
    toggleGoalMode,
    toggleOperatorMode,
    toggleOrchestratorMode,
    toggleDraftMode,
  } = useComposerModes({
    leadingMode,
    skillNames,
    planAdjustToken,
    ref,
    setDraft,
    onDraftChange,
    syncHasValue,
    attachmentsRef,
    setPlusOpen,
  });
  const modeIndent = leadingMode ? MODE_COMMAND_INDENT : undefined;
  useLayoutEffect(() => {
    // The indent can rewrap the first line after the input already resized.
    if (ref.current) resizeComposer(ref.current);
  }, [modeIndent]);

  useEffect(() => {
    if (!runnerEnabled) {
      setRunnerLive(false);
      return;
    }
    if (busy) setRunnerLive(true);
  }, [busy, runnerEnabled]);

  useEffect(() => {
    setSkillActive((index) =>
      rankedSkills.length === 0 ? 0 : Math.min(index, rankedSkills.length - 1),
    );
  }, [rankedSkills.length, setSkillActive]);
  useEffect(() => {
    if (draftResetCount === 0) return;
    pasteGenerationRef.current += 1;
    setDraftSelected(false);
    setPlanSelected(false);
    setGoalSelected(false);
    setOrchestrationSelected(false);
    resetAfterDraftReset();
    closeMcp();
    clearMcp();
  }, [
    draftResetCount,
    clearMcp,
    closeMcp,
    pasteGenerationRef,
    resetAfterDraftReset,
    setDraftSelected,
    setGoalSelected,
    setOrchestrationSelected,
    setPlanSelected,
  ]);

  const { syncHighlightScroll } = useComposerHighlight({ ref, highlightRef, draft });

  // `/btw ` opens the side conversation as soon as it is typed, carrying any
  // text after it over as the unsent side question.
  const enterBtwFromPrefix = useCallback(
    (el: HTMLTextAreaElement) => {
      if (!onBtwCommand || inboxCard || noteCard || handoffCard) return false;
      if (attachmentsRef.current.length > 0) return false;
      const rest = consumeBtwPrefix(el.value);
      if (rest == null || onBtwCommand(rest, { draft: true }) === false) {
        return false;
      }
      replaceComposerText(el, "");
      resizeComposer(el);
      draftRevisionRef.current += 1;
      setDraft("");
      onDraftChange?.("");
      syncHasValue("", attachmentsRef.current);
      setSlash(null);
      setMention(null);
      return true;
    },
    [
      draftRevisionRef,
      handoffCard,
      inboxCard,
      noteCard,
      onBtwCommand,
      onDraftChange,
      setDraft,
      setMention,
      setSlash,
      syncHasValue,
    ],
  );

  const { pickSkill, pickMention } = useComposerPicks({
    ref,
    slashRef,
    mentionRef,
    mentionIndexRef,
    onDraftChange,
    syncHasValue,
    attachmentsRef,
    openMcpPicker,
    openSessionFolderPicker,
    onPlaceInFolder,
    setDraft,
    setSlash,
    setCreatingSkill,
    setMention,
    enterBtwFromPrefix,
  });

  useComposerFocus({ ref, focused, disabled, question, busy, focusToken });

  const { createSkill } = useComposerSkillCreation({
    ref,
    slashRef,
    executionCwd,
    attachments,
    setDraft,
    syncHasValue,
    setCreatingSkill,
    setSlash,
    setCreateError,
    setCreateBusy,
    refreshSkills: skillCatalog.refresh,
    onOpenFile,
  });

  const {
    resendEdited,
    setResendEdited,
    restoreDraft,
    exitEditMode,
    recallLastTurn,
  } = useComposerEditLastTurn({
    editLastTurnSupported,
    lastTurnRecall,
    sessionId,
    onEditingLastTurnChange,
    onRecallLastTurnReady,
    ref,
    attachmentsRef,
    borrowedAttachmentIdsRef,
    draftRevisionRef,
    pasteGenerationRef,
    setDraft,
    setAttachments,
    syncHasValue,
    onDraftChange,
    onDraftAttachmentsChange,
    setPlusOpen,
    setSlash,
    setMention,
    closeMcp,
    clearMcp,
  });

  const submit = (value: string) => {
    if (disabled || worktreeRemoved || submitLockRef.current) return;
    submitLockRef.current = true;
    void completeSubmit(value).finally(() => {
      submitLockRef.current = false;
    });
  };
  /**
   * Sends a goal subcommand right away. The pill keeps the command out of the
   * composer, so the draft briefly holds it while the turn starts.
   */
  const sendGoalSubcommand = (arg: string) => {
    const el = ref.current;
    if (!el || disabled || worktreeRemoved) return;
    if (
      onGoalAction &&
      (arg === "pause" || arg === "resume" || arg === "clear")
    ) {
      onGoalAction(arg);
      return;
    }
    const next = withGoalCommand(el.value, arg);
    el.value = next;
    resizeComposer(el);
    setDraft(next);
    onDraftChange?.(next);
    syncHasValue(next, attachmentsRef.current);
    submit(next);
  };
  const completeSubmit = createComposerSubmit({
    disabled,
    worktreeRemoved,
    canSaveDraft,
    draftSelected,
    remote,
    hideTopBar: !!hideTopBar,
    harness,
    operatorSelected,
    goalSelected,
    planSelected,
    orchestrationSelected,
    sessionFolderSelected,
    resendEdited,
    inboxCard,
    noteCard,
    handoffCard,
    attachments,
    textareaRef: ref,
    attachmentsRef,
    borrowedAttachmentIdsRef,
    pasteFlightRef,
    pasteGenerationRef,
    draftRevisionRef,
    mcpSelected: mcp.selected,
    mcpContext: mcp.context,
    setMcpSelected: mcp.setSelected,
    clearMcp,
    openMcpPicker,
    onDraftChange,
    onDraftAttachmentsChange,
    onSaveDraft,
    onBtwCommand,
    onCompactContext,
    onPlaceInFolder,
    onSubmit,
    openSessionFolderPicker,
    restoreDraft,
    syncHasValue,
    onEditingLastTurnChange,
    setDraft,
    setAttachments,
    setDraftSelected,
    setPlusOpen,
    setSlash,
    setMention,
    setCreatingSkill,
    setCreateError,
    setPasteError,
    setResendEdited,
    setPlanSelected,
    setGoalSelected,
    setOperatorSelected,
    setOrchestrationSelected,
    setSessionFolderSelected,
    setSessionFolderOpen,
  });
  const onKeyDown = createComposerKeyDown({
    disabled,
    creatingSkill,
    mentionOpen,
    rankedFiles,
    mentionActive,
    setMentionActive,
    setMention,
    pickMention,
    slash,
    rankedSkills,
    skillActive,
    setSkillActive,
    setSlash,
    pickSkill,
    editLastTurnSupported,
    navigationEmpty,
    recallLastTurn,
    submit,
    openSessionFolderPicker,
  });

  const onComposerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (
      !draftWorkspace ||
      !onWorkspaceModeChange ||
      !enabled ||
      busy ||
      isImeComposition(e.nativeEvent) ||
      !isWorkspaceModeShortcut(e)
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const next =
      (workspaceMode ?? "current") === "current" ? "worktree" : "current";
    if (next === "worktree" && !resolvedWorktreeBase) return;
    onWorkspaceModeChange(
      next,
      next === "worktree" ? resolvedWorktreeBase : undefined,
    );
    ref.current?.focus();
  };

  const onPaste = createComposerPaste({
    attachmentsSupported,
    setPasteError,
    pasteGenerationRef,
    rememberAttachmentRead,
    addAttachments,
    attachmentsRef,
    // A remote project has no local folder to write into; the upload path
    // handles those attachments instead.
    workspaceCwd: remoteSession ? undefined : cwd,
  });

  // The inset layout keeps the box to the prompt and its actions; where the
  // work runs, and how full the context is, sit on the line beneath it. Its
  // top padding matches the composer's own bottom padding, and the right
  // padding centres the 14px context ring under the send button (border 1px,
  // toolbar px-2, half of the 26px button: 22px in, less half the ring).
  const workspaceBarOutside = insetLayout;
  // Without the bar above it, the field's own top padding is the box's top
  // edge. The field also starts two lines tall there, whether it is centred
  // in an empty session (`shell`) or docked under a transcript, so both look
  // the same: `rows` sets the natural height and `min-h-16` (two 22px lines
  // plus the padding) keeps resizing from collapsing it.
  const fieldPadding = workspaceBarOutside
    ? "pt-3.5 pb-1.5 min-h-16"
    : shell
      ? "py-4"
      : "py-3";
  const placeholderText = worktreeRemoved
    ? t("composer.ph_worktree")
    : inboxCard
      ? t("composer.ph_inbox")
      : noteCard
        ? t("composer.ph_note")
        : (placeholder ?? t("composer.ph_default"));
  const handleInput = (el: HTMLTextAreaElement) => {
    if (enterBtwFromPrefix(el)) return;
    resizeComposer(el);
    draftRevisionRef.current += 1;
    setDraft(el.value);
    mcp.retain(el.value);
    setPasteError(null);
    if (
      sessionFolderSelected &&
      !consumeSessionFolderCommand(el.value).matched
    ) {
      setSessionFolderSelected(false);
    }
    syncHasValue(el.value, attachments);
    syncTokensFromTextarea(el);
  };
  const workspaceBar = hideTopBar ? null : (
    <ComposerContextBar
      workspaceBarOutside={workspaceBarOutside}
      remote={remote}
      hideProjectPicker={hideProjectPicker}
      cwd={cwd}
      executionCwd={executionCwd}
      recents={recents}
      projectLogoPath={projectLogoPath}
      enabled={enabled}
      onCwdChange={onCwdChange}
      onNewTerminal={onNewTerminal}
      worktreeRemoved={worktreeRemoved}
      hideBranchPicker={hideBranchPicker}
      draftWorkspace={draftWorkspace}
      onWorkspaceModeChange={onWorkspaceModeChange}
      onWorktreeBaseChange={onWorktreeBaseChange}
      workspaceMode={workspaceMode}
      resolvedWorktreeBase={resolvedWorktreeBase}
      busy={busy}
      branch={branch}
      onBranchChange={onBranchChange}
      onWorktreeChange={onWorktreeChange}
      onManageWorktrees={onManageWorktrees}
      onFocus={() => ref.current?.focus()}
      context={context}
      compacting={compacting}
      compactSupported={compactSupported}
      onCompactContext={onCompactContext}
      contextAnchor={boxRef}
    />
  );
  return (
    <div
      data-composer
      className={`relative shrink-0 ${shell || compact ? "" : "p-1.5 pt-0"}`}
      onMouseDown={disabled ? undefined : onFocus}
      onKeyDownCapture={disabled ? undefined : onComposerKeyDown}
    >
      <ComposerOverlays
        shell={shell}
        compact={compact}
        question={question}
        onQuestionReply={onQuestionReply}
        onQuestionInteraction={onQuestionInteraction}
        mcpPickerOpen={mcp.open}
        mcpConnections={mcp.connections}
        mcpLoading={mcp.loading}
        mcpError={mcp.error}
        onMcpPick={mcp.pick}
        onMcpManage={() => {
          closeMcp();
          window.dispatchEvent(new Event("kernelcode:open-mcp-settings"));
        }}
        onMcpDismiss={(reason) => {
          closeMcp();
          if (reason === "escape") ref.current?.focus();
        }}
        sessionFolderOpen={sessionFolderOpen}
        sessionFolders={sessionFolders}
        onSessionFolderPick={(target) => {
          setSessionFolderOpen(false);
          setSessionFolderSelected(true);
          onPlaceInFolder?.(target);
          const el = ref.current;
          if (!el) return;
          const cursor = el.selectionStart ?? el.value.length;
          if (/^\s*\/add-to-folder$/i.test(el.value)) {
            const next = `${el.value} `;
            replaceComposerText(el, next);
            resizeComposer(el);
            setDraft(next);
            syncHasValue(next, attachmentsRef.current);
          } else {
            el.setSelectionRange(cursor, cursor);
          }
          requestAnimationFrame(() => el.focus());
        }}
        onSessionFolderDismiss={() => {
          setSessionFolderOpen(false);
          ref.current?.focus();
        }}
        skillPickerOpen={skillPickerOpen}
        rankedSkills={rankedSkills}
        slashQuery={slash?.query ?? ""}
        skillActive={skillActive}
        creatingSkill={creatingSkill}
        executionCwd={executionCwd}
        createError={createError}
        createBusy={createBusy}
        onSkillActive={setSkillActive}
        onPickSkill={pickSkill}
        onSkillStartCreate={() => {
          setCreatingSkill(true);
          setCreateError(null);
        }}
        onSkillCancelCreate={() => {
          setCreatingSkill(false);
          setCreateError(null);
          const el = ref.current;
          if (el) syncTokensFromTextarea(el);
          el?.focus();
        }}
        onCreateSkill={createSkill}
        mentionOpen={mentionOpen}
        pickerOpen={pickerOpen}
        rankedFiles={rankedFiles}
        mentionQuery={mention?.query ?? ""}
        mentionActive={mentionActive}
        mentionLoading={mentionLoading}
        notesEnabled={notesEnabled}
        onMentionActive={setMentionActive}
        onPickMention={pickMention}
        beforeComposer={
          <>
            {children}
            <ModelRepairNotice
              harness={harness}
              model={model}
              onUseModel={onModelChange}
            />
            {usageLimit ? (
              <UsageLimitNotice
                limit={usageLimit}
                onResume={onUsageLimitResume}
                onResumeAtReset={onUsageLimitResumeAtReset}
                onDismiss={onUsageLimitDismiss}
              />
            ) : null}
            <MessageQueue
              messages={queuedMessages}
              status={queueStatus}
              onDelete={onDeleteQueuedMessage}
              onEdit={onEditQueuedMessage}
              onEditingChange={onQueuedMessageEditingChange}
              onSteer={onSteerQueuedMessage}
              onResume={onResumeQueue}
            />
          </>
        }
      >
        <div
          ref={boxRef}
          data-composer-box
          data-composer-editing={resendEdited ? "" : undefined}
          className={`relative z-10 border ${
            resendEdited
              ? "edit-last-turn-composer rounded-lg"
              : "rounded-lg border-content/10 has-focus:border-content/20"
          } ${
            fileDrag
              ? "border-accent/60"
              : resendEdited
                ? ""
                : "border-content/10 has-focus:border-content/20"
          }`}
        >
          {fileDrag ? (
            <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center rounded-[inherit] bg-accent/8 text-[12px] text-content/70">
              {t("composer.drop")}
            </div>
          ) : null}
          {attachments.length > 0 ? (
            <AttachmentGallery
              attachments={attachments}
              flaggedIds={duplicateFlag.ids}
              flagToken={duplicateFlag.token}
              onRemove={removeAttachment}
            />
          ) : null}

          {workspaceBarOutside ? null : workspaceBar}

          {pasteError ? (
            <p role="alert" className="px-3 pt-2 text-xs text-red-400">
              {pasteError}
            </p>
          ) : null}

          {inboxCard ? (
            <InboxMiniCard card={inboxCard} onDismiss={onInboxCardDismiss} />
          ) : null}

          {noteCard ? (
            <NoteMiniCard card={noteCard} onDismiss={onNoteCardDismiss} />
          ) : null}

          <ComposerField
            textareaRef={ref}
            highlightRef={highlightRef}
            draft={draft}
            mode={leadingMode}
            names={skillNames}
            mentions={mentionIndex.labels}
            mcpTags={mcp.selected}
            modeIndent={modeIndent}
            fieldPadding={fieldPadding}
            navigationEmpty={navigationEmpty}
            workspaceBarOutside={workspaceBarOutside}
            autocorrect={autocorrect}
            mountDraft={mountDraft}
            placeholder={placeholderText}
            inputAriaLabel={inputAriaLabel}
            disabled={disabled}
            onFocus={onFocus}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onScroll={syncHighlightScroll}
            onTokens={syncTokensFromTextarea}
            onInput={handleInput}
          />
          <ComposerToolbar
            compact={compact}
            workspaceBarOutside={workspaceBarOutside}
            plus={{
              anchor: plusRef,
              open: plusOpen,
              onToggle: () => setPlusOpen((open) => !open),
              onDismiss: () => setPlusOpen(false),
              attachmentsSupported,
              remote,
              remoteFeatures,
              harness,
              planActive,
              goalActive,
              operatorActive,
              orchestrationActive,
              draftActive,
              hasGoalSkill,
              hideTopBar: !!hideTopBar,
              showDraft: !!canSaveDraft && !!onSaveDraft,
              onUpload: openAttachmentPicker,
              onTogglePlan: togglePlanMode,
              onToggleGoal: toggleGoalMode,
              onToggleOperator: toggleOperatorMode,
              onToggleOrchestrator: toggleOrchestratorMode,
              onToggleDraft: toggleDraftMode,
            }}
            modes={{
              operator: operatorActive,
              orchestration: orchestrationActive,
              plan: planActive,
              goal: goalActive,
              draft: draftActive,
              onClearOperator: () => {
                setOperatorSelected(false);
                clearLeadingMode(OPERATOR_COMMAND.name);
                ref.current?.focus();
              },
              onClearOrchestrator: () => {
                setOrchestrationSelected(false);
                clearLeadingMode(ORCHESTRATOR_COMMAND.name);
                ref.current?.focus();
              },
              onClearPlan: () => {
                setPlanSelected(false);
                clearLeadingMode(PLAN_COMMAND.name);
                ref.current?.focus();
              },
              onClearDraft: () => {
                setDraftSelected(false);
                clearLeadingMode(DRAFT_COMMAND.name);
                ref.current?.focus();
              },
              onGoalCommand: (arg) => {
                if (arg) sendGoalSubcommand(arg);
                else activateGoal();
              },
            }}
            model={{
              harness,
              model,
              values: modelSettings,
              allowedHarnesses: allowedModelHarnesses,
              project: cwd,
              hideSettings: controlsBeside,
              hotkeys: hotkeys && enabled,
              controlsBeside,
              runtimeMode,
              busy,
              onChange: onModelChange,
              onSettingsChange: (settings) => onModelSettingsChange?.(settings),
              onRuntimeModeChange,
              onClose: () => ref.current?.focus(),
            }}
            resendEdited={resendEdited}
            onExitEditMode={exitEditMode}
            action={
              <ComposerAction
                busy={busy}
                disabled={disabled}
                hasValue={hasValue && !worktreeRemoved}
                allowBusySubmit={allowBusySubmit}
                label={
                  draftActive ? t("composer.save_draft") : t("composer.send")
                }
                onSend={() => submit(ref.current?.value ?? "")}
                onStop={() => onStop?.()}
              />
            }
          />
        </div>
        {workspaceBarOutside ? workspaceBar : null}
        {runnerLive && runnerEnabled && !remote ? (
          <ComposerRunner
            boxRef={boxRef}
            cwd={cwd}
            busy={busy}
            enabled={enabled}
            onExited={() => setRunnerLive(false)}
          />
        ) : null}
      </ComposerOverlays>
    </div>
  );
}
