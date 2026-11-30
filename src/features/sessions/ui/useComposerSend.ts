import type { RefObject } from "react";
import type { InboxComposerCard } from "../../inbox/model/githubTasks";
import type { NoteComposerCard } from "../../notes/data/notes";
import type { MentionToken } from "../../files/model/fileMentions";
import type { SlashToken } from "../../skills/model/skills";
import type { GoalAction } from "../model/goalCommand";
import { withGoalCommand } from "../model/goalCommand";
import type { HandoffComposerCard } from "../model/handoff";
import type { McpTag } from "../model/mcpPicker";
import type { SessionFolderTarget } from "../model/sessionFolders";
import type {
  Attachment,
  ComposerTurnOptions,
  HarnessId,
} from "../model/session";
import { resizeComposer } from "../model/composerResize";
import { createComposerSubmit } from "./composerSubmit";

type SubmitOptions = {
  canSaveDraft: boolean;
  remote: boolean;
  hideTopBar: boolean;
  harness: HarnessId;
  inboxCard?: InboxComposerCard;
  noteCard?: NoteComposerCard;
  handoffCard?: HandoffComposerCard;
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
  onEditingLastTurnChange?: (editing: boolean) => void;
};

type Options = {
  disabled: boolean;
  worktreeRemoved: boolean;
  submitLockRef: RefObject<boolean>;
  ref: RefObject<HTMLTextAreaElement | null>;
  onGoalAction?: (action: GoalAction) => void;
  draft: {
    setDraft: (text: string) => void;
    syncHasValue: (text: string, files: Attachment[]) => void;
    draftRevisionRef: RefObject<number>;
  };
  attachments: {
    attachments: Attachment[];
    setAttachments: (files: Attachment[]) => void;
    setPasteError: (error: string | null) => void;
    attachmentsRef: RefObject<Attachment[]>;
    borrowedAttachmentIdsRef: RefObject<Set<string>>;
    pasteFlightRef: RefObject<Promise<void> | null>;
    pasteGenerationRef: RefObject<number>;
  };
  overlay: {
    sessionFolderSelected: boolean;
    setSessionFolderSelected: (value: boolean) => void;
    setSessionFolderOpen: (value: boolean) => void;
    openSessionFolderPicker: () => void;
    setPlusOpen: (value: boolean) => void;
    setSlash: (value: SlashToken | null) => void;
    setMention: (value: MentionToken | null) => void;
    setCreatingSkill: (value: boolean) => void;
    setCreateError: (value: string | null) => void;
  };
  modes: {
    draftSelected: boolean;
    operatorSelected: boolean;
    goalSelected: boolean;
    planSelected: boolean;
    orchestrationSelected: boolean;
    setPlanSelected: (value: boolean) => void;
    setGoalSelected: (value: boolean) => void;
    setOperatorSelected: (value: boolean) => void;
    setOrchestrationSelected: (value: boolean) => void;
    setDraftSelected: (value: boolean) => void;
  };
  mcp: {
    selected: McpTag[];
    context: (text: string) => string | undefined;
    setSelected: (tags: McpTag[]) => void;
    clear: () => void;
    openPicker: (at?: number | null) => void;
  };
  edit: {
    resendEdited: boolean;
    setResendEdited: (value: boolean) => void;
    restoreDraft: (
      text: string,
      files: Attachment[],
      borrowedIds?: ReadonlySet<string>,
    ) => void;
  };
  options: SubmitOptions;
};

/**
 * The composer's send path: the submit lock, command handling, draft clearing
 * on success, and the goal subcommands that bypass the field.
 */
export function useComposerSend({
  disabled,
  worktreeRemoved,
  submitLockRef,
  ref,
  onGoalAction,
  draft,
  attachments,
  overlay,
  modes,
  mcp,
  edit,
  options,
}: Options) {
  const completeSubmit = createComposerSubmit({
    disabled,
    worktreeRemoved,
    canSaveDraft: options.canSaveDraft,
    draftSelected: modes.draftSelected,
    remote: options.remote,
    hideTopBar: options.hideTopBar,
    harness: options.harness,
    operatorSelected: modes.operatorSelected,
    goalSelected: modes.goalSelected,
    planSelected: modes.planSelected,
    orchestrationSelected: modes.orchestrationSelected,
    sessionFolderSelected: overlay.sessionFolderSelected,
    resendEdited: edit.resendEdited,
    inboxCard: options.inboxCard,
    noteCard: options.noteCard,
    handoffCard: options.handoffCard,
    attachments: attachments.attachments,
    textareaRef: ref,
    attachmentsRef: attachments.attachmentsRef,
    borrowedAttachmentIdsRef: attachments.borrowedAttachmentIdsRef,
    pasteFlightRef: attachments.pasteFlightRef,
    pasteGenerationRef: attachments.pasteGenerationRef,
    draftRevisionRef: draft.draftRevisionRef,
    mcpSelected: mcp.selected,
    mcpContext: mcp.context,
    setMcpSelected: mcp.setSelected,
    clearMcp: mcp.clear,
    openMcpPicker: mcp.openPicker,
    onDraftChange: options.onDraftChange,
    onDraftAttachmentsChange: options.onDraftAttachmentsChange,
    onSaveDraft: options.onSaveDraft,
    onBtwCommand: options.onBtwCommand,
    onCompactContext: options.onCompactContext,
    onPlaceInFolder: options.onPlaceInFolder,
    onSubmit: options.onSubmit,
    openSessionFolderPicker: overlay.openSessionFolderPicker,
    restoreDraft: edit.restoreDraft,
    syncHasValue: draft.syncHasValue,
    onEditingLastTurnChange: options.onEditingLastTurnChange,
    setDraft: draft.setDraft,
    setAttachments: attachments.setAttachments,
    setDraftSelected: modes.setDraftSelected,
    setPlusOpen: overlay.setPlusOpen,
    setSlash: overlay.setSlash,
    setMention: overlay.setMention,
    setCreatingSkill: overlay.setCreatingSkill,
    setCreateError: overlay.setCreateError,
    setPasteError: attachments.setPasteError,
    setResendEdited: edit.setResendEdited,
    setPlanSelected: modes.setPlanSelected,
    setGoalSelected: modes.setGoalSelected,
    setOperatorSelected: modes.setOperatorSelected,
    setOrchestrationSelected: modes.setOrchestrationSelected,
    setSessionFolderSelected: overlay.setSessionFolderSelected,
    setSessionFolderOpen: overlay.setSessionFolderOpen,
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
    draft.setDraft(next);
    options.onDraftChange?.(next);
    draft.syncHasValue(next, attachments.attachmentsRef.current);
    submit(next);
  };

  return { submit, sendGoalSubcommand };
}
