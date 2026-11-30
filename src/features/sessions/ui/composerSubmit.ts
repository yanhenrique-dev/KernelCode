import type { RefObject } from "react";
import type { Attachment, ComposerTurnOptions, HarnessId } from "../model/session";
import type { InboxComposerCard } from "../../inbox/model/githubTasks";
import type { HandoffComposerCard } from "../model/handoff";
import type { NoteComposerCard } from "../../notes/data/notes";
import type { MentionToken } from "../../files/model/fileMentions";
import type { SlashToken } from "../../skills/model/skills";
import type { SessionFolderTarget } from "../model/sessionFolders";
import type { McpTag } from "../model/mcpPicker";
import { revokeAttachment } from "../model/attachments";
import { composeInboxMessage } from "../../inbox/model/githubTasks";
import { isNativeCommandPrompt } from "../../skills/model/skills";
import { consumeBtwCommand } from "../model/btw";
import { isCompactCommand } from "../model/compact";
import { consumeDraftCommand } from "../model/draftCommand";
import { hasGoalCommand } from "../model/goalCommand";
import { isMcpCommand } from "../model/mcpCommand";
import { consumeOperatorCommand } from "../model/operatorCommand";
import { consumeOrchestratorCommand } from "../model/orchestratorCommand";
import { consumePlanCommand } from "../model/plan";
import { consumeSessionFolderCommand } from "../model/sessionFolderCommand";

type Options = {
  disabled: boolean;
  worktreeRemoved: boolean;
  canSaveDraft: boolean;
  draftSelected: boolean;
  remote: boolean;
  hideTopBar: boolean;
  harness: HarnessId;
  operatorSelected: boolean;
  goalSelected: boolean;
  planSelected: boolean;
  orchestrationSelected: boolean;
  sessionFolderSelected: boolean;
  resendEdited: boolean;
  inboxCard?: InboxComposerCard;
  noteCard?: NoteComposerCard;
  handoffCard?: HandoffComposerCard;
  attachments: Attachment[];
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  attachmentsRef: RefObject<Attachment[]>;
  borrowedAttachmentIdsRef: RefObject<Set<string>>;
  pasteFlightRef: RefObject<Promise<void> | null>;
  pasteGenerationRef: RefObject<number>;
  draftRevisionRef: RefObject<number>;
  mcpSelected: McpTag[];
  /** Context to attach to the prompt without putting it in the transcript. */
  mcpContext: (text: string) => string | undefined;
  setMcpSelected: (tags: McpTag[]) => void;
  clearMcp: () => void;
  openMcpPicker: (at?: number | null) => void;
  onDraftChange?: (text: string) => void;
  onDraftAttachmentsChange?: (attachments: Attachment[]) => void;
  onSaveDraft?: (text: string, attachments: Attachment[]) => boolean | void;
  onBtwCommand?: (text: string) => boolean | void;
  onCompactContext?: () => boolean;
  onPlaceInFolder?: (target: SessionFolderTarget) => void;
  onSubmit: (
    text: string,
    attachments: Attachment[],
    options?: ComposerTurnOptions,
  ) => boolean | void;
  openSessionFolderPicker: () => void;
  restoreDraft: (
    text: string,
    files: Attachment[],
    borrowedIds?: ReadonlySet<string>,
  ) => void;
  syncHasValue: (text: string, files: Attachment[]) => void;
  onEditingLastTurnChange?: (editing: boolean) => void;
  setDraft: (text: string) => void;
  setAttachments: (files: Attachment[]) => void;
  setDraftSelected: (value: boolean) => void;
  setPlusOpen: (value: boolean) => void;
  setSlash: (value: SlashToken | null) => void;
  setMention: (value: MentionToken | null) => void;
  setCreatingSkill: (value: boolean) => void;
  setCreateError: (value: string | null) => void;
  setPasteError: (value: string | null) => void;
  setResendEdited: (value: boolean) => void;
  setPlanSelected: (value: boolean) => void;
  setGoalSelected: (value: boolean) => void;
  setOperatorSelected: (value: boolean) => void;
  setOrchestrationSelected: (value: boolean) => void;
  setSessionFolderSelected: (value: boolean) => void;
  setSessionFolderOpen: (value: boolean) => void;
};

/** Builds the composer's send path: commands first, then draft, BTW and turn. */
export function createComposerSubmit(options: Options) {
  const {
    disabled,
    worktreeRemoved,
    canSaveDraft,
    draftSelected,
    remote,
    hideTopBar,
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
    textareaRef,
    attachmentsRef,
    borrowedAttachmentIdsRef,
    pasteFlightRef,
    pasteGenerationRef,
    draftRevisionRef,
    mcpSelected,
    mcpContext,
    setMcpSelected,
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
  } = options;

  const releaseAttachments = (files: Attachment[]) => {
    for (const file of files) {
      if (borrowedAttachmentIdsRef.current.has(file.id)) continue;
      revokeAttachment(file);
      // A deferred rejection may restore this exact object after the send;
      // the durable path/data still renders, the revoked blob must not.
      delete file.previewUrl;
    }
  };

  return async (submittedValue: string) => {
    let pending = pasteFlightRef.current;
    const generation = pasteGenerationRef.current;
    while (pending) {
      await pending;
      // A reset or an earlier send retired this draft while the read was out.
      if (pasteGenerationRef.current !== generation) return;
      pending = pasteFlightRef.current;
    }
    const value = textareaRef.current?.value ?? submittedValue;
    if (disabled || worktreeRemoved) return;
    if (isMcpCommand(value)) {
      if (textareaRef.current) {
        textareaRef.current.value = "";
        textareaRef.current.style.height = "auto";
      }
      setDraft("");
      onDraftChange?.("");
      setSlash(null);
      syncHasValue("", attachments);
      openMcpPicker(0);
      return;
    }
    const draftCommand = canSaveDraft
      ? consumeDraftCommand(value)
      : { text: value, matched: false };
    if ((draftSelected || draftCommand.matched) && onSaveDraft) {
      const files = attachmentsRef.current;
      const text = draftCommand.text;
      if (!text.trim() && files.length === 0) return;
      const accepted = onSaveDraft(text, files);
      if (accepted === false || !textareaRef.current) return;
      pasteGenerationRef.current += 1;
      textareaRef.current.value = "";
      textareaRef.current.style.height = "auto";
      setDraft("");
      onDraftChange?.("");
      setAttachments([]);
      setDraftSelected(false);
      clearMcp();
      setPlusOpen(false);
      setSlash(null);
      setMention(null);
      setCreatingSkill(false);
      setCreateError(null);
      syncHasValue("", []);
      releaseAttachments(files);
      onDraftAttachmentsChange?.([]);
      return;
    }
    const folderCommand = consumeSessionFolderCommand(value);
    const btwCommand = consumeBtwCommand(value);
    if (
      btwCommand.matched &&
      onBtwCommand &&
      attachmentsRef.current.length === 0 &&
      !inboxCard &&
      !noteCard &&
      !handoffCard
    ) {
      const accepted = onBtwCommand(btwCommand.text);
      if (accepted === false) return;
      pasteGenerationRef.current += 1;
      if (textareaRef.current) {
        textareaRef.current.value = "";
        textareaRef.current.style.height = "auto";
      }
      setDraft("");
      onDraftChange?.("");
      setPlusOpen(false);
      setSlash(null);
      setMention(null);
      setCreatingSkill(false);
      setCreateError(null);
      syncHasValue("", []);
      return;
    }
    if (folderCommand.matched && onPlaceInFolder && !sessionFolderSelected) {
      openSessionFolderPicker();
      return;
    }

    if (isCompactCommand(value)) {
      if (!onCompactContext?.()) return;
      if (!textareaRef.current) return;
      pasteGenerationRef.current += 1;
      textareaRef.current.value = "";
      textareaRef.current.style.height = "auto";
      setDraft("");
      onDraftChange?.("");
      setPlusOpen(false);
      setSlash(null);
      setMention(null);
      setCreatingSkill(false);
      setCreateError(null);
      syncHasValue("", attachmentsRef.current);
      return;
    }

    const command = consumePlanCommand(
      folderCommand.matched && sessionFolderSelected
        ? folderCommand.text
        : value,
    );
    const orchestratorCommand =
      !remote && !hideTopBar && !command.planning
        ? consumeOrchestratorCommand(command.text)
        : { text: command.text, matched: false };
    const text = isNativeCommandPrompt(orchestratorCommand.text, harness)
      ? orchestratorCommand.text
      : composeInboxMessage(inboxCard, orchestratorCommand.text);
    const submittedText =
      operatorSelected && !consumeOperatorCommand(text).matched
        ? `/operator ${text}`
        : text;
    // The Goal pill hides the command, so it joins the text here, after the
    // other modes have shaped it.
    const goalText =
      goalSelected && text && !hasGoalCommand(submittedText)
        ? `/goal ${submittedText}`
        : submittedText;
    const files = attachmentsRef.current;
    if (!text && files.length === 0 && !noteCard && !handoffCard) return;
    // Clear the parent draft before onSubmit. The app can synchronously remount
    // the composer when the first message leaves an empty session (EmptySession →
    // docked layout). If draftRef still holds the sent text, the new instance
    // resurrects it as initialDraft.
    const resendDraftRevision = draftRevisionRef.current;
    const submissionRevision = draftRevisionRef.current;
    const resendBorrowedAttachmentIds = new Set(
      borrowedAttachmentIdsRef.current,
    );
    const resendSelectedMcp = mcpSelected;
    onDraftChange?.("");
    const promptContext = mcpContext(goalText);
    const accepted = onSubmit(goalText, files, {
      ...(promptContext ? { context: promptContext } : {}),
      onDeferredRejected: () => {
        if (draftRevisionRef.current !== submissionRevision) return;
        restoreDraft(text, files, resendBorrowedAttachmentIds);
        setMcpSelected(resendSelectedMcp);
        setResendEdited(false);
        onEditingLastTurnChange?.(false);
      },
      intent:
        planSelected || command.planning
          ? "plan"
          : orchestrationSelected || orchestratorCommand.matched
            ? "orchestrate"
            : "default",
      ...(resendEdited
        ? {
            resendEdited: true,
            onResendRejected: ({ providerRewound }) => {
              if (draftRevisionRef.current !== resendDraftRevision) return;
              restoreDraft(text, files, resendBorrowedAttachmentIds);
              setMcpSelected(resendSelectedMcp);
              setResendEdited(!providerRewound);
              onEditingLastTurnChange?.(!providerRewound);
            },
          }
        : {}),
    });
    // The app can reject a turn before it is recorded (for example while an
    // orchestration is paused). Keep the user's text, files and selected mode
    // intact so resolving the blocker never destroys their work.
    if (accepted === false) {
      restoreDraft(text, files);
      return;
    }
    pasteGenerationRef.current += 1;
    if (textareaRef.current) {
      textareaRef.current.value = "";
      textareaRef.current.style.height = "auto";
    }
    setDraft("");
    onDraftChange?.("");
    releaseAttachments(files);
    borrowedAttachmentIdsRef.current.clear();
    attachmentsRef.current = [];
    setAttachments([]);
    onDraftAttachmentsChange?.([]);
    clearMcp();
    setResendEdited(false);
    onEditingLastTurnChange?.(false);
    setPlanSelected(false);
    setGoalSelected(false);
    setOperatorSelected(false);
    setOrchestrationSelected(false);
    setSessionFolderSelected(false);
    setSessionFolderOpen(false);
    setPlusOpen(false);
    setSlash(null);
    setMention(null);
    setCreatingSkill(false);
    setCreateError(null);
    setPasteError(null);
    syncHasValue("", []);
  };
}
