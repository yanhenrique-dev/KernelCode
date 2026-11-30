import { useEffect, useLayoutEffect, useRef } from "react";
import { resizeComposer } from "../model/composerResize";
import { harnessSupportsAttachments, type Attachment } from "../model/session";
import { composerAttachmentsSupported } from "./composerAttachments";
import { leadingModeCommand, MODE_COMMAND_INDENT } from "./modeCommands";
import type { ComposerProps } from "./ComposerContract";
import { useComposerAttachments } from "./useComposerAttachments";
import { useComposerDisplayPrefs } from "./useComposerDisplayPrefs";
import { useComposerDraft } from "./useComposerDraft";
import { useComposerMcp } from "./useComposerMcp";
import { useComposerMentionCatalog } from "./useComposerMentionCatalog";
import { useComposerModes } from "./useComposerModes";
import { useComposerOverlayState } from "./useComposerOverlayState";
import { useComposerSlashCatalog } from "./useComposerSlashCatalog";
import { useComposerWorktreeBase } from "./useComposerWorktreeBase";

/**
 * The composer's own state: refs, draft, attachments, pickers and catalogs.
 * The view reads it once; the interaction hook derives send and key handling
 * from it without owning another copy.
 */
export function useComposerState({
  enabled = true,
  disabled = false,
  harness,
  planAdjustToken,
  model,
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
  quoteRequest,
  initialDraft,
  initialAttachments,
  draftResetToken,
  inboxCard,
  noteCard,
  handoffCard,
  busy = false,
  draftWorkspace = false,
  workspaceMode,
  worktreeBase,
  worktreeRemoved = false,
  canSaveDraft = false,
  onSaveDraft,
  onWorktreeBaseChange,
  onDraftChange,
  onQuoteRequestConsumed,
  onDraftAttachmentsChange,
}: ComposerProps) {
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
    mention,
    setMention,
    setMentionActive,
    setSkillActive,
    resetTransientOverlays,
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
  const { draft, setDraft, syncHasValue, draftRevisionRef, insertDraftText } =
    draftApi;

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
  const { attachments } = attachmentsApi;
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
  const modeIndent = leadingMode ? MODE_COMMAND_INDENT : undefined;
  useLayoutEffect(() => {
    // The indent can rewrap the first line after the input already resized.
    if (ref.current) resizeComposer(ref.current);
  }, [modeIndent]);

  return {
    // Resolved props and view-only flags.
    enabled,
    disabled,
    harness,
    model,
    modelSettings,
    runtimeMode,
    cwd,
    executionCwd,
    branch,
    recents,
    hideProjectPicker,
    hideBranchPicker,
    hideTopBar,
    remote,
    remoteFeatures,
    inboxCard,
    noteCard,
    handoffCard,
    busy,
    worktreeRemoved,
    canSaveDraft,
    // Refs and values derived from them.
    ref,
    boxRef,
    highlightRef,
    attachmentsRef,
    borrowedAttachmentIdsRef,
    submitLockRef,
    resolvedWorktreeBase,
    insetLayout,
    controlsBeside,
    runnerEnabled,
    autocorrect,
    projectLogoPath,
    // The pickers, draft, attachments and catalogs the handlers consume.
    overlay,
    draftApi,
    notesEnabled,
    mentionOpen,
    mentionIndex,
    mentionIndexRef,
    rankedFiles,
    mentionLoading,
    mcp,
    rankedSkills,
    skillNames,
    hasGoalSkill,
    refreshSkills,
    attachmentsSupported,
    attachmentsApi,
    navigationEmpty,
    leadingMode,
    modes,
    modeIndent,
  };
}

export type ComposerState = ReturnType<typeof useComposerState>;
