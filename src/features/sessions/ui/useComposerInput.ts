import { useCallback, type RefObject } from "react";
import type { InboxComposerCard } from "../../inbox/model/githubTasks";
import type { NoteComposerCard } from "../../notes/data/notes";
import type { MentionToken } from "../../files/model/fileMentions";
import type { SlashToken } from "../../skills/model/skills";
import { consumeBtwPrefix } from "../model/btw";
import { resizeComposer } from "../model/composerResize";
import { consumeSessionFolderCommand } from "../model/sessionFolderCommand";
import type { Attachment } from "../model/session";
import type { HandoffComposerCard } from "../model/handoff";
import { replaceComposerText } from "./composerTextEdit";

type Options = {
  cards: {
    inboxCard?: InboxComposerCard;
    noteCard?: NoteComposerCard;
    handoffCard?: HandoffComposerCard;
  };
  onBtwCommand?: (
    text: string,
    options?: { draft?: boolean },
  ) => boolean | void;
  attachmentsRef: RefObject<Attachment[]>;
  files: Attachment[];
  mcp: { retain: (text: string) => void };
  setPasteError: (error: string | null) => void;
  draft: {
    setDraft: (text: string) => void;
    syncHasValue: (text: string, files: Attachment[]) => void;
    draftRevisionRef: RefObject<number>;
  };
  overlay: {
    sessionFolderSelected: boolean;
    setSessionFolderSelected: (value: boolean) => void;
    setSlash: (value: SlashToken | null) => void;
    setMention: (value: MentionToken | null) => void;
    syncTokensFromTextarea: (el: HTMLTextAreaElement) => void;
  };
  onDraftChange?: (text: string) => void;
};

/**
 * Typing and `/btw ` handling. A prefix that opens the side conversation
 * consumes the field before any draft or token state sees the text.
 */
export function useComposerInput({
  cards,
  onBtwCommand,
  attachmentsRef,
  files,
  mcp,
  setPasteError,
  draft,
  overlay,
  onDraftChange,
}: Options) {
  const { setDraft, syncHasValue, draftRevisionRef } = draft;
  const {
    sessionFolderSelected,
    setSessionFolderSelected,
    setSlash,
    setMention,
    syncTokensFromTextarea,
  } = overlay;

  const enterBtwFromPrefix = useCallback(
    (el: HTMLTextAreaElement) => {
      if (
        !onBtwCommand ||
        cards.inboxCard ||
        cards.noteCard ||
        cards.handoffCard
      ) {
        return false;
      }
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
      attachmentsRef,
      cards.handoffCard,
      cards.inboxCard,
      cards.noteCard,
      draftRevisionRef,
      onBtwCommand,
      onDraftChange,
      setDraft,
      setMention,
      setSlash,
      syncHasValue,
    ],
  );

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
    syncHasValue(el.value, files);
    syncTokensFromTextarea(el);
  };

  return { enterBtwFromPrefix, handleInput };
}
