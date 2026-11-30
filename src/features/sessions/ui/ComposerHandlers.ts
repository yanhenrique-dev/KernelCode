import { useEffect, type KeyboardEvent } from "react";
import { isImeComposition } from "../../../shared/lib/keyboard";
import { isWorkspaceModeShortcut } from "../../workspace/ui/WorkspacePicker";
import type { ComposerProps } from "./ComposerContract";
import type { ComposerState } from "./ComposerState";
import { createComposerKeyDown } from "./composerKeyDown";
import { createComposerPaste } from "./composerPaste";
import { useComposerEditLastTurn } from "./useComposerEditLastTurn";
import { useComposerFocus } from "./useComposerFocus";
import { useComposerHighlight } from "./useComposerHighlight";
import { useComposerInput } from "./useComposerInput";
import { useComposerPicks } from "./useComposerPicks";
import { useComposerSend } from "./useComposerSend";
import { useComposerSkillCreation } from "./useComposerSkillCreation";

/**
 * The composer's interaction layer: field input, pickers, shortcuts, edit
 * last turn, submission and paste. It only reads the state hook's snapshot.
 */
export function useComposerHandlers(
  props: ComposerProps,
  state: ComposerState,
) {
  const {
    ref,
    highlightRef,
    attachmentsRef,
    borrowedAttachmentIdsRef,
    submitLockRef,
    draftApi,
    attachmentsApi,
    overlay,
    modes,
    mcp,
  } = state;
  const {
    setDraftSelected,
    setPlanSelected,
    setGoalSelected,
    setOrchestrationSelected,
  } = modes;
  const { resetAfterDraftReset } = overlay;
  const { close: closeMcp, clear: clearMcp } = mcp;
  useEffect(() => {
    if (draftApi.draftResetCount === 0) return;
    attachmentsApi.pasteGenerationRef.current += 1;
    setDraftSelected(false);
    setPlanSelected(false);
    setGoalSelected(false);
    setOrchestrationSelected(false);
    resetAfterDraftReset();
    closeMcp();
    clearMcp();
  }, [
    draftApi.draftResetCount,
    attachmentsApi.pasteGenerationRef,
    clearMcp,
    closeMcp,
    resetAfterDraftReset,
    setDraftSelected,
    setGoalSelected,
    setOrchestrationSelected,
    setPlanSelected,
  ]);
  const { syncHighlightScroll } = useComposerHighlight({
    ref,
    highlightRef,
    draft: draftApi.draft,
  });

  const { enterBtwFromPrefix, handleInput } = useComposerInput({
    cards: {
      inboxCard: state.inboxCard,
      noteCard: state.noteCard,
      handoffCard: state.handoffCard,
    },
    onBtwCommand: props.onBtwCommand,
    attachmentsRef,
    files: attachmentsApi.attachments,
    mcp,
    setPasteError: attachmentsApi.setPasteError,
    draft: draftApi,
    overlay,
    onDraftChange: props.onDraftChange,
  });

  const { pickSkill, pickMention, pickSessionFolder } = useComposerPicks({
    ref,
    slashRef: overlay.slashRef,
    mentionRef: overlay.mentionRef,
    mentionIndexRef: state.mentionIndexRef,
    onDraftChange: props.onDraftChange,
    syncHasValue: draftApi.syncHasValue,
    attachmentsRef,
    openMcpPicker: mcp.openPicker,
    openSessionFolderPicker: overlay.openSessionFolderPicker,
    onPlaceInFolder: props.onPlaceInFolder,
    setSessionFolderOpen: overlay.setSessionFolderOpen,
    setSessionFolderSelected: overlay.setSessionFolderSelected,
    setDraft: draftApi.setDraft,
    setSlash: overlay.setSlash,
    setCreatingSkill: overlay.setCreatingSkill,
    setMention: overlay.setMention,
    enterBtwFromPrefix,
  });

  useComposerFocus({
    ref,
    focused: props.focused,
    disabled: state.disabled,
    question: props.question,
    busy: state.busy,
    focusToken: props.focusToken,
  });

  const { createSkill, startSkillCreation, cancelSkillCreation } =
    useComposerSkillCreation({
      ref,
      slashRef: overlay.slashRef,
      executionCwd: state.executionCwd,
      attachments: attachmentsApi.attachments,
      setDraft: draftApi.setDraft,
      syncHasValue: draftApi.syncHasValue,
      setCreatingSkill: overlay.setCreatingSkill,
      setSlash: overlay.setSlash,
      setCreateError: overlay.setCreateError,
      setCreateBusy: overlay.setCreateBusy,
      syncTokensFromTextarea: overlay.syncTokensFromTextarea,
      refreshSkills: state.refreshSkills,
      onOpenFile: props.onOpenFile,
    });

  const editLastTurn = useComposerEditLastTurn({
    editLastTurnSupported: props.editLastTurnSupported ?? false,
    lastTurnRecall: props.lastTurnRecall ?? null,
    sessionId: props.sessionId,
    onEditingLastTurnChange: props.onEditingLastTurnChange,
    onRecallLastTurnReady: props.onRecallLastTurnReady,
    ref,
    attachmentsRef,
    borrowedAttachmentIdsRef,
    draftRevisionRef: draftApi.draftRevisionRef,
    pasteGenerationRef: attachmentsApi.pasteGenerationRef,
    setDraft: draftApi.setDraft,
    setAttachments: attachmentsApi.setAttachments,
    syncHasValue: draftApi.syncHasValue,
    onDraftChange: props.onDraftChange,
    onDraftAttachmentsChange: props.onDraftAttachmentsChange,
    setPlusOpen: overlay.setPlusOpen,
    setSlash: overlay.setSlash,
    setMention: overlay.setMention,
    closeMcp: mcp.close,
    clearMcp: mcp.clear,
  });
  const { resendEdited, exitEditMode, recallLastTurn } = editLastTurn;

  const { submit, sendGoalSubcommand } = useComposerSend({
    disabled: state.disabled,
    worktreeRemoved: state.worktreeRemoved,
    submitLockRef,
    ref,
    onGoalAction: props.onGoalAction,
    draft: draftApi,
    attachments: {
      ...attachmentsApi,
      attachmentsRef,
      borrowedAttachmentIdsRef,
    },
    overlay,
    modes,
    mcp,
    edit: editLastTurn,
    options: {
      canSaveDraft: state.canSaveDraft,
      remote: state.remote,
      hideTopBar: !!state.hideTopBar,
      harness: state.harness,
      inboxCard: state.inboxCard,
      noteCard: state.noteCard,
      handoffCard: state.handoffCard,
      onDraftChange: props.onDraftChange,
      onDraftAttachmentsChange: props.onDraftAttachmentsChange,
      onSaveDraft: props.onSaveDraft,
      onBtwCommand: props.onBtwCommand,
      onCompactContext: props.onCompactContext,
      onPlaceInFolder: props.onPlaceInFolder,
      onSubmit: props.onSubmit,
      onEditingLastTurnChange: props.onEditingLastTurnChange,
    },
  });
  const onKeyDown = createComposerKeyDown({
    disabled: state.disabled,
    creatingSkill: overlay.creatingSkill,
    mentionOpen: state.mentionOpen,
    rankedFiles: state.rankedFiles,
    mentionActive: overlay.mentionActive,
    setMentionActive: overlay.setMentionActive,
    setMention: overlay.setMention,
    pickMention,
    slash: overlay.slash,
    rankedSkills: state.rankedSkills,
    skillActive: overlay.skillActive,
    setSkillActive: overlay.setSkillActive,
    setSlash: overlay.setSlash,
    pickSkill,
    editLastTurnSupported: props.editLastTurnSupported ?? false,
    navigationEmpty: state.navigationEmpty,
    recallLastTurn,
    submit,
    openSessionFolderPicker: overlay.openSessionFolderPicker,
  });

  const onComposerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (state.disabled) return;
    if (
      !(props.draftWorkspace ?? false) ||
      !props.onWorkspaceModeChange ||
      !state.enabled ||
      state.busy ||
      isImeComposition(e.nativeEvent) ||
      !isWorkspaceModeShortcut(e)
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const next =
      (props.workspaceMode ?? "current") === "current" ? "worktree" : "current";
    if (next === "worktree" && !state.resolvedWorktreeBase) return;
    props.onWorkspaceModeChange(
      next,
      next === "worktree" ? state.resolvedWorktreeBase : undefined,
    );
    ref.current?.focus();
  };

  const onPaste = createComposerPaste({
    attachmentsSupported: state.attachmentsSupported,
    setPasteError: attachmentsApi.setPasteError,
    pasteGenerationRef: attachmentsApi.pasteGenerationRef,
    rememberAttachmentRead: attachmentsApi.rememberAttachmentRead,
    addAttachments: attachmentsApi.addAttachments,
    attachmentsRef,
    // A remote project has no local folder to write into; the upload path
    // handles those attachments instead.
    workspaceCwd: state.remote ? undefined : state.cwd,
  });

  return {
    syncHighlightScroll,
    handleInput,
    pickSkill,
    pickMention,
    pickSessionFolder,
    createSkill,
    startSkillCreation,
    cancelSkillCreation,
    editLastTurn,
    resendEdited,
    exitEditMode,
    submit,
    sendGoalSubcommand,
    onKeyDown,
    onComposerKeyDown,
    onPaste,
  };
}

export type ComposerHandlers = ReturnType<typeof useComposerHandlers>;
