import { useCallback, useEffect, useState, type RefObject } from "react";
import type { MentionToken } from "../../files/model/fileMentions";
import type { SlashToken } from "../../skills/model/skills";
import { revokeAttachment } from "../model/attachments";
import { resizeComposer } from "../model/composerResize";
import type { LastTurnRecall } from "../model/editLastTurn";
import type { Attachment } from "../model/session";

type Options = {
  editLastTurnSupported: boolean;
  lastTurnRecall: LastTurnRecall | null;
  sessionId?: string;
  onEditingLastTurnChange?: (editing: boolean) => void;
  onRecallLastTurnReady?: (recall: () => void) => void;
  ref: RefObject<HTMLTextAreaElement | null>;
  attachmentsRef: RefObject<Attachment[]>;
  borrowedAttachmentIdsRef: RefObject<Set<string>>;
  draftRevisionRef: RefObject<number>;
  pasteGenerationRef: RefObject<number>;
  setDraft: (text: string) => void;
  setAttachments: (files: Attachment[]) => void;
  syncHasValue: (text: string, files: Attachment[]) => void;
  onDraftChange?: (text: string) => void;
  onDraftAttachmentsChange?: (attachments: Attachment[]) => void;
  setPlusOpen: (open: boolean) => void;
  setSlash: (value: SlashToken | null) => void;
  setMention: (value: MentionToken | null) => void;
  closeMcp: () => void;
  clearMcp: () => void;
};

/**
 * "Edit last turn": restores the previous turn into the composer, tracks
 * whether the next send is a resend, and leaves edit mode on session changes.
 */
export function useComposerEditLastTurn({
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
}: Options) {
  const [resendEdited, setResendEdited] = useState(false);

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
    [
      attachmentsRef,
      borrowedAttachmentIdsRef,
      onDraftAttachmentsChange,
      onDraftChange,
      ref,
      setAttachments,
      setDraft,
      syncHasValue,
    ],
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
    attachmentsRef,
    borrowedAttachmentIdsRef,
    clearMcp,
    closeMcp,
    draftRevisionRef,
    onDraftChange,
    onEditingLastTurnChange,
    pasteGenerationRef,
    ref,
    setAttachments,
    setDraft,
    setMention,
    setPlusOpen,
    setSlash,
    syncHasValue,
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
  }, [draftRevisionRef, sessionId, onEditingLastTurnChange]);

  useEffect(() => {
    if (editLastTurnSupported) return;
    setResendEdited(false);
    onEditingLastTurnChange?.(false);
  }, [editLastTurnSupported, onEditingLastTurnChange]);

  useEffect(() => {
    if (!editLastTurnSupported || !onRecallLastTurnReady) return;
    onRecallLastTurnReady(recallLastTurn);
  }, [editLastTurnSupported, onRecallLastTurnReady, recallLastTurn]);

  return {
    resendEdited,
    setResendEdited,
    restoreDraft,
    exitEditMode,
    recallLastTurn,
  };
}
