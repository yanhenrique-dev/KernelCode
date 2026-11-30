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
import {
  revokeAttachment,
} from "../model/attachments";
import { resizeComposer, restoreComposerSize } from "../model/composerResize";
import type { ContextUsage } from "../model/contextUsage";
import {
  loadProjectFiles,
  peekProjectFiles,
  recentOpenedFiles,
  subscribeProjectFiles,
} from "../../files/model/fileIndex";
import {
  mentionTokenAt,
  rankMentionFiles,
  sharedMentionIndex,
  type MentionIndex,
  type MentionToken,
} from "../../files/model/fileMentions";
import type { ProjectFile } from "../../../platform/tauri/fs";
import type { InboxComposerCard } from "../../inbox/model/githubTasks";
import type { HandoffComposerCard } from "../model/handoff";
import {
  looksLikeProject,
  type RecentProject,
} from "../../projects/model/recents";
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
  createBlankSkill,
  rankSkills,
  hasNativeCommands,
  slashTokenAt,
  type SlashToken,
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
import { consumeQuoteRequest, type QuoteRequest } from "../model/quoteDraft";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { useProjectBranchesState } from "../../source-control/hooks/useProjectBranches";
import {
  MODEL_CONTROLS_DEFAULT,
  loadComposerRunner,
  loadModelControls,
  loadNotesEnabled,
  subscribeComposerRunner,
  subscribeModelControls,
  subscribeNotesEnabled,
} from "../../settings/model/settings";
import {
  loadNotes,
  peekNotes,
  rankNoteFiles,
  notesAsProjectFiles,
  type Note,
  type NoteComposerCard,
} from "../../notes/data/notes";
import { resolveTabGroupLogo } from "../../workspace/model/tabGroups";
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
import {
  loadSessionFolders,
  type SessionFolderTarget,
  type SessionFolder,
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
  const plusRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const attachmentsRef = useRef<Attachment[]>(initialAttachments ?? []);
  const borrowedAttachmentIdsRef = useRef(new Set<string>());
  const consumedQuoteId = useRef<number | null>(null);
  const draftRevisionRef = useRef(0);
  const draftResetTokenRef = useRef(draftResetToken);
  const submitLockRef = useRef(false);
  const positionedInitialDraft = useRef(false);
  const slashRef = useRef<SlashToken | null>(null);
  const mentionRef = useRef<MentionToken | null>(null);
  const [draft, setDraft] = useState(initialDraft ?? "");
  // React rewrites a textarea's text node whenever defaultValue changes, and
  // WebKit then resets the field, committing any IME composition. Parents
  // re-render with the latest draft (remote sessions on every poll), so keep
  // the mount-time value; the effect below applies later changes.
  const [mountDraft] = useState(initialDraft);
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
  const [hasValue, setHasValue] = useState(
    () =>
      (initialDraft ?? "").trim().length > 0 ||
      (initialAttachments?.length ?? 0) > 0 ||
      !!inboxCard ||
      !!noteCard ||
      !!handoffCard,
  );
  const [plusOpen, setPlusOpen] = useState(false);
  const [slash, setSlash] = useState<SlashToken | null>(null);
  const [skillActive, setSkillActive] = useState(0);
  const [creatingSkill, setCreatingSkill] = useState(false);
  const [sessionFolderOpen, setSessionFolderOpen] = useState(false);
  const [sessionFolders, setSessionFolders] = useState<SessionFolder[]>([]);
  const [sessionFolderSelected, setSessionFolderSelected] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);
  const remote = remoteSession;
  // Local indexes (files, skills) must never read a remote session's path.
  const localCwd = remote ? "" : executionCwd;
  // Inactive tabs stay mounted. Their composers let go of the project listing
  // and pick it up again when shown.
  const fileCwd = enabled ? localCwd : "";
  const [files, setFiles] = useState<ProjectFile[]>(
    () => peekProjectFiles(fileCwd) ?? [],
  );
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const notesEnabled = useSyncExternalStore(
    subscribeNotesEnabled,
    loadNotesEnabled,
    () => true,
  );
  const modelControls = useSyncExternalStore(
    subscribeModelControls,
    loadModelControls,
    () => MODEL_CONTROLS_DEFAULT,
  );
  const controlsBeside = modelControls === "beside";
  const [notes, setNotes] = useState<Note[]>(() => peekNotes() ?? []);
  const [mention, setMention] = useState<MentionToken | null>(null);
  const [mentionActive, setMentionActive] = useState(0);
  const [resendEdited, setResendEdited] = useState(false);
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

  slashRef.current = slash;
  mentionRef.current = mention;

  const mentionOpen =
    !remote && mention !== null && (looksLikeProject(cwd) || notesEnabled);
  const syncHasValue = useCallback(
    (text: string, files: Attachment[]) => {
      setHasValue(
        text.trim().length > 0 ||
          files.length > 0 ||
          !!inboxCard ||
          !!noteCard ||
          !!handoffCard,
      );
    },
    [inboxCard, noteCard, handoffCard],
  );

  const insertMcpText = useCallback(
    (text: string) => {
      draftRevisionRef.current += 1;
      setDraft(text);
      syncHasValue(text, attachmentsRef.current);
      setMention(null);
    },
    [syncHasValue],
  );
  const mcp = useComposerMcp({
    executionCwd,
    harness,
    sessionId,
    textareaRef: ref,
    onInsert: insertMcpText,
  });
  const { openPicker: openMcpPicker, close: closeMcp, clear: clearMcp } = mcp;

  const skillPickerOpen = creatingSkill || slash !== null;
  const pickerOpen = skillPickerOpen || sessionFolderOpen || mcp.open;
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
  const mentionIndex = useMemo(
    () =>
      sharedMentionIndex(files, notesEnabled ? notesAsProjectFiles(notes) : []),
    [files, notes, notesEnabled],
  );
  const mentionIndexRef = useRef<MentionIndex>(mentionIndex);
  mentionIndexRef.current = mentionIndex;
  const rankedFiles = useMemo(() => {
    if (!mentionOpen) return [];
    const fileHits = looksLikeProject(executionCwd)
      ? rankMentionFiles(
          files,
          mention?.query ?? "",
          recentOpenedFiles(executionCwd),
        )
      : [];
    const noteHits = notesEnabled
      ? rankNoteFiles(notes, mention?.query ?? "")
      : [];
    const seen = new Set(noteHits.map((file) => file.path));
    return [...noteHits, ...fileHits.filter((file) => !seen.has(file.path))];
  }, [executionCwd, files, mention?.query, mentionOpen, notes, notesEnabled]);

  useEffect(() => {
    syncHasValue(ref.current?.value ?? "", attachmentsRef.current);
  }, [inboxCard, noteCard, handoffCard, syncHasValue]);

  useEffect(() => {
    if (!runnerEnabled) {
      setRunnerLive(false);
      return;
    }
    if (busy) setRunnerLive(true);
  }, [busy, runnerEnabled]);

  useEffect(() => {
    setSkillActive(0);
  }, [slash?.query, cwd]);

  useEffect(() => {
    setSessionFolderOpen(false);
    setSessionFolderSelected(false);
  }, [cwd]);

  useEffect(() => {
    setSkillActive((index) =>
      rankedSkills.length === 0 ? 0 : Math.min(index, rankedSkills.length - 1),
    );
  }, [rankedSkills.length]);

  useEffect(() => {
    let cancelled = false;
    const apply = (next: ProjectFile[]) => {
      if (!cancelled) setFiles(next);
    };
    const cached = peekProjectFiles(fileCwd);
    apply(cached ?? []);
    if (!fileCwd) return;
    void loadProjectFiles(fileCwd, mentionOpen)
      .then(apply)
      .catch(() => undefined);
    const unsub = subscribeProjectFiles(() => {
      const next = peekProjectFiles(fileCwd);
      if (next) apply(next);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [fileCwd, mentionOpen]);

  useEffect(() => {
    if (!mentionOpen || !notesEnabled) return;
    let cancelled = false;
    void loadNotes().then((next) => {
      if (!cancelled) setNotes(next);
    });
    return () => {
      cancelled = true;
    };
  }, [mentionOpen, notesEnabled]);

  useEffect(() => {
    setMentionActive(0);
  }, [mention?.query, cwd]);

  useEffect(() => {
    setMentionActive((index) =>
      rankedFiles.length === 0 ? 0 : Math.min(index, rankedFiles.length - 1),
    );
  }, [rankedFiles.length]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !initialDraft) return;
    const changed = el.value !== initialDraft;
    const needsPosition = !positionedInitialDraft.current;
    // After the first placement the composer owns its value. A streaming
    // parent echo must not rewrite a focused field: doing so swallowed native
    // undo steps and could land stale text while the user was typing.
    if (changed && needsPosition) el.value = initialDraft;
    if (!positionedInitialDraft.current) {
      const end = el.value.length;
      el.setSelectionRange(end, end);
      positionedInitialDraft.current = true;
    }
    // The parent echoes typed drafts back during streaming. onInput already
    // sized that value; only measure a restored or first-positioned draft.
    if (changed || needsPosition) resizeComposer(el);
  }, [initialDraft]);

  // Measure once the browser has laid out the activated pane. A synchronous
  // read here forces layout before the pooled transcript has been attached,
  // then forces it again when that transcript restores its scroll position.
  // ResizeObserver also handles inbox portals and drafts resized while hidden.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const observer = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.contentRect.width > 0))
        restoreComposerSize(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled]);

  useEffect(() => {
    onDraftChange?.(draft);
  }, [draft, onDraftChange]);
  useEffect(() => {
    if (
      draftResetToken == null ||
      draftResetTokenRef.current === draftResetToken
    ) {
      return;
    }
    draftResetTokenRef.current = draftResetToken;
    pasteGenerationRef.current += 1;
    draftRevisionRef.current += 1;
    if (ref.current) {
      ref.current.value = "";
      ref.current.style.height = "auto";
    }
    setDraft("");
    onDraftChange?.("");
    setDraftSelected(false);
    setPlanSelected(false);
    setGoalSelected(false);
    setOrchestrationSelected(false);
    setSessionFolderSelected(false);
    setSessionFolderOpen(false);
    closeMcp();
    clearMcp();
    setPlusOpen(false);
    setSlash(null);
    setMention(null);
    setCreatingSkill(false);
    setCreateError(null);
    syncHasValue("", attachmentsRef.current);
  }, [
    draftResetToken,
    clearMcp,
    closeMcp,
    onDraftChange,
    syncHasValue,
    pasteGenerationRef,
    setDraftSelected,
    setGoalSelected,
    setOrchestrationSelected,
    setPlanSelected,
  ]);

  const { syncHighlightScroll } = useComposerHighlight({ ref, highlightRef, draft });

  const syncTokensFromTextarea = (el: HTMLTextAreaElement) => {
    if (creatingSkill) return;
    const cursor = el.selectionStart ?? 0;
    const token = slashTokenAt(el.value, cursor, hasNativeCommands(harness));
    setSlash(token);
    setMention(token ? null : mentionTokenAt(el.value, cursor));
  };

  const openSessionFolderPicker = useCallback(() => {
    setSessionFolders(loadSessionFolders(cwd));
    setSessionFolderOpen(true);
  }, [cwd]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !quoteRequest) return;

    const result = consumeQuoteRequest(
      el.value,
      consumedQuoteId.current,
      quoteRequest,
    );
    consumedQuoteId.current = result.consumedId;
    if (result.changed) {
      replaceComposerText(el, result.draft);
      resizeComposer(el);
      setDraft(result.draft);
      syncHasValue(result.draft, attachmentsRef.current);
      setSlash(null);
      setMention(null);
      setCreatingSkill(false);
      setCreateError(null);
      el.focus();
    }
    onQuoteRequestConsumed?.(quoteRequest.id);
  }, [onQuoteRequestConsumed, quoteRequest, syncHasValue]);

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
      handoffCard,
      inboxCard,
      noteCard,
      onBtwCommand,
      onDraftChange,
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

  const restoreDraft = useCallback(
    (
      text: string,
      nextAttachments: Attachment[],
      borrowedIds: ReadonlySet<string> = borrowedAttachmentIdsRef.current,
    ) => {
      setDraft(text);
      onDraftChange?.(text);
      if (ref.current) {
        ref.current.value = text;
        resizeComposer(ref.current);
      }

      const nextIds = new Set(nextAttachments.map((file) => file.id));
      for (const file of attachmentsRef.current) {
        if (
          nextIds.has(file.id) ||
          borrowedAttachmentIdsRef.current.delete(file.id)
        ) {
          continue;
        }
        revokeAttachment(file);
      }
      borrowedAttachmentIdsRef.current = new Set(
        nextAttachments
          .filter((file) => borrowedIds.has(file.id))
          .map((file) => file.id),
      );
      attachmentsRef.current = nextAttachments;
      setAttachments(nextAttachments);
      onDraftAttachmentsChange?.(nextAttachments);
      syncHasValue(text, nextAttachments);
      ref.current?.focus();
    },
    [onDraftAttachmentsChange, onDraftChange, syncHasValue, setAttachments],
  );

  const exitEditMode = useCallback(() => {
    draftRevisionRef.current += 1;
    pasteGenerationRef.current += 1;
    if (ref.current) {
      ref.current.value = "";
      ref.current.style.height = "auto";
    }
    setDraft("");
    onDraftChange?.("");
    const previous = attachmentsRef.current;
    for (const file of previous) {
      if (!borrowedAttachmentIdsRef.current.delete(file.id)) {
        revokeAttachment(file);
      }
    }
    attachmentsRef.current = [];
    setAttachments([]);
    setResendEdited(false);
    onEditingLastTurnChange?.(false);
    setPlusOpen(false);
    setSlash(null);
    setMention(null);
    closeMcp();
    clearMcp();
    syncHasValue("", []);
    ref.current?.focus();
  }, [
    clearMcp,
    closeMcp,
    onDraftChange,
    onEditingLastTurnChange,
    syncHasValue,
    pasteGenerationRef,
    setAttachments,
  ]);

  const recallLastTurn = useCallback(() => {
    if (!editLastTurnSupported || !lastTurnRecall) return;
    if (resendEdited) {
      exitEditMode();
      return;
    }
    restoreDraft(
      lastTurnRecall.text,
      lastTurnRecall.attachments,
      new Set(lastTurnRecall.attachments.map((file) => file.id)),
    );
    setResendEdited(true);
    onEditingLastTurnChange?.(true);
  }, [
    editLastTurnSupported,
    exitEditMode,
    lastTurnRecall,
    onEditingLastTurnChange,
    resendEdited,
    restoreDraft,
  ]);

  useEffect(() => {
    draftRevisionRef.current += 1;
    setResendEdited(false);
    onEditingLastTurnChange?.(false);
  }, [sessionId, onEditingLastTurnChange]);

  useEffect(() => {
    if (editLastTurnSupported) return;
    setResendEdited(false);
    onEditingLastTurnChange?.(false);
  }, [editLastTurnSupported, onEditingLastTurnChange]);

  useEffect(() => {
    if (!editLastTurnSupported || !onRecallLastTurnReady) return;
    onRecallLastTurnReady(recallLastTurn);
  }, [editLastTurnSupported, onRecallLastTurnReady, recallLastTurn]);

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
        onCreateSkill={(name, scope) => {
          setCreateBusy(true);
          setCreateError(null);
          void createBlankSkill({ cwd: executionCwd, name, scope })
            .then((path) => {
              const el = ref.current;
              const token = slashRef.current;
              if (el && token) {
                const rest = el.value.slice(token.end).replace(/^\s/, "");
                const next = `${el.value.slice(0, token.start)}${rest}`;
                replaceComposerText(el, next, { caret: token.start });
                resizeComposer(el);
                setDraft(next);
                syncHasValue(next, attachments);
              }
              setCreatingSkill(false);
              setSlash(null);
              setCreateError(null);
              void skillCatalog
                .refresh({ refresh: true })
                .catch(() => undefined);
              onOpenFile?.(path);
              el?.focus();
            })
            .catch((err: unknown) => {
              setCreateError(err instanceof Error ? err.message : String(err));
            })
            .finally(() => setCreateBusy(false));
        }}
        mentionOpen={mentionOpen}
        pickerOpen={pickerOpen}
        rankedFiles={rankedFiles}
        mentionQuery={mention?.query ?? ""}
        mentionActive={mentionActive}
        mentionLoading={
          looksLikeProject(executionCwd) &&
          peekProjectFiles(executionCwd) == null
        }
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
