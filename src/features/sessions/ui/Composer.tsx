import {
  useEffect,
  useLayoutEffect,
  useRef,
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
import type { GoalAction } from "../model/goalCommand";
import { ComposerBox } from "./ComposerBox";
import { ComposerNotices } from "./ComposerNotices";
import { ComposerOverlays } from "./ComposerOverlays";
import { ComposerRunnerMount } from "./ComposerRunnerMount";
import { ComposerToolbarHost } from "./ComposerToolbarHost";
import { ComposerWorkspaceBar } from "./ComposerWorkspaceBar";
import { isWorkspaceModeShortcut } from "../../workspace/ui/WorkspacePicker";
import type { Worktree } from "../../source-control/model/worktrees";
import type { QuoteRequest } from "../model/quoteDraft";
import type { NoteComposerCard } from "../../notes/data/notes";
import { leadingModeCommand, MODE_COMMAND_INDENT } from "./modeCommands";
import type { SessionFolderTarget } from "../model/sessionFolders";
import { useComposerMcp } from "./useComposerMcp";
import { useComposerAttachments } from "./useComposerAttachments";
import { useComposerModes } from "./useComposerModes";
import { useComposerPicks } from "./useComposerPicks";
import { useComposerFocus } from "./useComposerFocus";
import { useComposerHighlight } from "./useComposerHighlight";
import { createComposerKeyDown } from "./composerKeyDown";
import { createComposerPaste } from "./composerPaste";
import { useComposerDraft } from "./useComposerDraft";
import { useComposerEditLastTurn } from "./useComposerEditLastTurn";
import { useComposerMentionCatalog } from "./useComposerMentionCatalog";
import { useComposerOverlayState } from "./useComposerOverlayState";
import { useComposerSkillCreation } from "./useComposerSkillCreation";
import { useComposerOverlayProps } from "./useComposerOverlayProps";
import { useComposerDisplayPrefs } from "./useComposerDisplayPrefs";
import { useComposerSlashCatalog } from "./useComposerSlashCatalog";
import { useComposerWorktreeBase } from "./useComposerWorktreeBase";
import { useComposerInput } from "./useComposerInput";
import { useComposerSend } from "./useComposerSend";
import type { LastTurnRecall } from "../model/editLastTurn";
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
  const resolvedWorktreeBase = useComposerWorktreeBase({
    executionCwd,
    draftWorkspace,
    enabled,
    busy,
    worktreeBase,
    branch,
    workspaceMode,
    onWorktreeBaseChange,
  });
  const remote = remoteSession;
  // Local indexes (files, skills) must never read a remote session's path.
  const localCwd = remote ? "" : executionCwd;
  const {
    insetLayout,
    controlsBeside,
    runnerEnabled,
    autocorrect,
    projectLogoPath,
  } = useComposerDisplayPrefs(cwd);

  const overlay = useComposerOverlayState({ cwd, harness });
  const {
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
    setSessionFolderOpen,
    setSessionFolderSelected,
    setCreateError,
    setCreateBusy,
    syncTokensFromTextarea,
    openSessionFolderPicker,
    resetTransientOverlays,
    resetAfterDraftReset,
  } = overlay;

  const draftApi = useComposerDraft({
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
    draft,
    setDraft,
    mountDraft,
    hasValue,
    syncHasValue,
    draftRevisionRef,
    draftResetCount,
    insertDraftText,
  } = draftApi;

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

  const { rankedSkills, skillNames, hasGoalSkill, refreshSkills } =
    useComposerSlashCatalog({
      harness,
      remote,
      hideTopBar: !!hideTopBar,
      canSaveDraft: !!(canSaveDraft && onSaveDraft),
      remotePlan: !!remoteFeatures?.plan,
      pickerOpen: overlay.pickerOpen || mcp.open,
      query: slash?.query ?? "",
      executionCwd: localCwd,
      sessionId,
      setSkillActive,
    });
  const attachmentsSupported = composerAttachmentsSupported({
    allowAttachments,
    remote,
    remoteAttachments: !!remoteFeatures?.attachments,
    harnessSupports: harnessSupportsAttachments(),
  });
  const attachmentsApi = useComposerAttachments({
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
  const {
    attachments,
    setAttachments,
    pasteError,
    setPasteError,
    duplicateFlag,
    addAttachments,
    removeAttachment,
    rememberAttachmentRead,
    pasteGenerationRef,
    fileDrag,
    openAttachmentPicker,
  } = attachmentsApi;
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
  const leadingMode = leadingModeCommand(draft, skillNames);
  const modes = useComposerModes({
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
  const {
    setPlanSelected,
    setGoalSelected,
    setOrchestrationSelected,
    setDraftSelected,
    draftActive,
    activateGoal,
  } = modes;
  const modeIndent = leadingMode ? MODE_COMMAND_INDENT : undefined;
  useLayoutEffect(() => {
    // The indent can rewrap the first line after the input already resized.
    if (ref.current) resizeComposer(ref.current);
  }, [modeIndent]);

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

  const { enterBtwFromPrefix, handleInput } = useComposerInput({
    cards: { inboxCard, noteCard, handoffCard },
    onBtwCommand,
    attachmentsRef,
    files: attachments,
    mcp,
    setPasteError,
    draft: draftApi,
    overlay,
    onDraftChange,
  });

  const { pickSkill, pickMention, pickSessionFolder } = useComposerPicks({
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
    setSessionFolderOpen,
    setSessionFolderSelected,
    setDraft,
    setSlash,
    setCreatingSkill,
    setMention,
    enterBtwFromPrefix,
  });

  useComposerFocus({ ref, focused, disabled, question, busy, focusToken });

  const { createSkill, startSkillCreation, cancelSkillCreation } =
    useComposerSkillCreation({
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
      syncTokensFromTextarea,
      refreshSkills,
      onOpenFile,
    });

  const editLastTurn = useComposerEditLastTurn({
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
  const { resendEdited, exitEditMode, recallLastTurn } = editLastTurn;

  const { submit, sendGoalSubcommand } = useComposerSend({
    disabled,
    worktreeRemoved,
    submitLockRef,
    ref,
    onGoalAction,
    draft: draftApi,
    attachments: { ...attachmentsApi, attachmentsRef, borrowedAttachmentIdsRef },
    overlay,
    modes,
    mcp,
    edit: editLastTurn,
    options: {
      canSaveDraft,
      remote,
      hideTopBar: !!hideTopBar,
      harness,
      inboxCard,
      noteCard,
      handoffCard,
      onDraftChange,
      onDraftAttachmentsChange,
      onSaveDraft,
      onBtwCommand,
      onCompactContext,
      onPlaceInFolder,
      onSubmit,
      onEditingLastTurnChange,
    },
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
  const focusComposer = () => ref.current?.focus();
  const workspaceBar = (
    <ComposerWorkspaceBar
      hidden={hideTopBar}
      outside={workspaceBarOutside}
      project={{
        remote,
        hideProjectPicker,
        cwd,
        executionCwd,
        recents,
        projectLogoPath,
        enabled,
        worktreeRemoved,
        onCwdChange,
        onNewTerminal,
      }}
      worktree={{
        hideBranchPicker,
        draftWorkspace,
        workspaceMode,
        resolvedWorktreeBase,
        busy,
        branch,
        onWorkspaceModeChange,
        onWorktreeBaseChange,
        onBranchChange,
        onWorktreeChange,
        onManageWorktrees,
      }}
      context={{
        usage: context,
        compacting,
        compactSupported,
        onCompactContext,
        anchor: boxRef,
      }}
      onFocus={focusComposer}
    />
  );
  // A session-folder pick turns the slash command into text the picker owns.
  const dismissSessionFolder = () => setSessionFolderOpen(false);
  const notices = (
    <ComposerNotices
      harness={harness}
      model={model}
      onUseModel={onModelChange}
      usageLimit={usageLimit}
      onResume={onUsageLimitResume}
      onResumeAtReset={onUsageLimitResumeAtReset}
      onDismiss={onUsageLimitDismiss}
      messages={queuedMessages}
      status={queueStatus}
      onDelete={onDeleteQueuedMessage}
      onEdit={onEditQueuedMessage}
      onEditingChange={onQueuedMessageEditingChange}
      onSteer={onSteerQueuedMessage}
      onQueueResume={onResumeQueue}
    >
      {children}
    </ComposerNotices>
  );
  const overlayProps = useComposerOverlayProps({
    shell,
    compact,
    beforeComposer: notices,
    question,
    onQuestionReply,
    onQuestionInteraction,
    mcp,
    focus: focusComposer,
    overlay,
    skill: {
      ranked: rankedSkills,
      onPick: pickSkill,
      createSkill,
      startSkillCreation,
      cancelSkillCreation,
    },
    mention: {
      open: mentionOpen,
      files: rankedFiles,
      loading: mentionLoading,
      notesEnabled,
      onPick: pickMention,
    },
    folder: { onPick: pickSessionFolder, onDismiss: dismissSessionFolder },
    executionCwd,
  });
  return (
    <div
      data-composer
      className={`relative shrink-0 ${shell || compact ? "" : "p-1.5 pt-0"}`}
      onMouseDown={disabled ? undefined : onFocus}
      onKeyDownCapture={disabled ? undefined : onComposerKeyDown}
    >
      <ComposerOverlays {...overlayProps}>
        <ComposerBox
          boxRef={boxRef}
          editing={resendEdited}
          fileDrag={fileDrag}
          attachments={attachments}
          duplicateFlag={duplicateFlag}
          onRemoveAttachment={removeAttachment}
          workspaceBar={workspaceBarOutside ? null : workspaceBar}
          workspaceBarOutside={workspaceBarOutside}
          pasteError={pasteError}
          inboxCard={inboxCard}
          noteCard={noteCard}
          onInboxCardDismiss={onInboxCardDismiss}
          onNoteCardDismiss={onNoteCardDismiss}
          field={{
            textareaRef: ref,
            highlightRef,
            draft,
            mode: leadingMode,
            names: skillNames,
            mentions: mentionIndex.labels,
            mcpTags: mcp.selected,
            modeIndent,
            fieldPadding,
            navigationEmpty,
            autocorrect,
            mountDraft,
            placeholder: placeholderText,
            inputAriaLabel,
            disabled,
            onFocus,
            onKeyDown,
            onPaste,
            onScroll: syncHighlightScroll,
            onTokens: syncTokensFromTextarea,
            onInput: handleInput,
          }}
          controls={
            <ComposerToolbarHost
              compact={compact}
              workspaceBarOutside={workspaceBarOutside}
              overlay={overlay}
              modes={modes}
              attachmentsSupported={attachmentsSupported}
              remote={remote}
              remoteFeatures={remoteFeatures}
              harness={harness}
              hasGoalSkill={hasGoalSkill}
              hideTopBar={!!hideTopBar}
              showDraft={!!canSaveDraft && !!onSaveDraft}
              onUpload={openAttachmentPicker}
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
                onSettingsChange: onModelSettingsChange,
                onRuntimeModeChange,
                onFocus: focusComposer,
              }}
              editing={{ active: resendEdited, onExit: exitEditMode }}
              action={{
                busy,
                disabled,
                hasValue: hasValue && !worktreeRemoved,
                allowBusySubmit,
                label: draftActive
                  ? t("composer.save_draft")
                  : t("composer.send"),
                onSend: () => submit(ref.current?.value ?? ""),
                onStop: () => onStop?.(),
              }}
              onGoalCommand={(arg) => {
                if (arg) sendGoalSubcommand(arg);
                else activateGoal();
              }}
            />
          }
        />
        {workspaceBarOutside ? workspaceBar : null}
        <ComposerRunnerMount
          boxRef={boxRef}
          cwd={cwd}
          busy={busy}
          enabled={enabled}
          remote={remote}
          runnerEnabled={runnerEnabled}
        />
      </ComposerOverlays>
    </div>
  );
}
