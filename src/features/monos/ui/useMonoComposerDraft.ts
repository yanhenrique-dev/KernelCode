import {
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  getComposerDraft,
  setComposerDraft,
} from "../../sessions/model/draftCache";
import {
  consumeQuoteRequest,
  type QuoteRequest,
} from "../../sessions/model/quoteDraft";
import { useComposerAutocorrect } from "../../settings/model/displayPrefs";

type Params = {
  sessionId: string;
  enabled: boolean;
  focusToken?: number;
  quoteRequest?: QuoteRequest;
  onQuoteRequestConsumed?: (id: number) => void;
  onDraftChange?: (text: string) => void;
  field: RefObject<HTMLTextAreaElement | null>;
};

/**
 * Owns the text the composer is drafting, its persistence, the quote insertion
 * and the emoji picker's selection. The field ref stays with the layout so the
 * caret can be restored after a pick.
 */
export function useMonoComposerDraft({
  sessionId,
  enabled,
  focusToken,
  quoteRequest,
  onQuoteRequestConsumed,
  onDraftChange,
  field,
}: Params) {
  const [text, setText] = useState(() => getComposerDraft(sessionId) ?? "");
  const autocorrect = useComposerAutocorrect();
  const textRef = useRef(text);
  const consumedQuote = useRef<number | null>(null);

  const update = (next: string) => {
    textRef.current = next;
    setText(next);
    setComposerDraft(sessionId, next);
    onDraftChange?.(next);
  };

  useLayoutEffect(() => {
    if (focusToken != null) field.current?.focus();
  }, [focusToken, field]);

  const emojiButton = useRef<HTMLButtonElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  // Where the pick goes: the field's selection when the picker opened.
  const emojiSelection = useRef<[number, number] | null>(null);
  const toggleEmoji = () => {
    if (emojiOpen) return setEmojiOpen(false);
    const el = field.current;
    emojiSelection.current = el ? [el.selectionStart, el.selectionEnd] : null;
    setEmojiOpen(true);
  };
  const insertEmoji = (emoji: string) => {
    const current = textRef.current;
    const [start, end] = emojiSelection.current ?? [
      current.length,
      current.length,
    ];
    update(current.slice(0, start) + emoji + current.slice(end));
    setEmojiOpen(false);
    const caret = start + emoji.length;
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(caret, caret);
    });
  };
  const dismissEmoji = () => {
    setEmojiOpen(false);
    field.current?.focus();
  };

  useLayoutEffect(() => {
    const next = consumeQuoteRequest(
      textRef.current,
      consumedQuote.current,
      quoteRequest,
    );
    consumedQuote.current = next.consumedId;
    if (next.changed) {
      update(next.draft);
      if (enabled) field.current?.focus();
    }
    if (next.consumedId != null) onQuoteRequestConsumed?.(next.consumedId);
  }, [quoteRequest, onQuoteRequestConsumed, enabled, field]);

  return {
    text,
    textRef,
    update,
    autocorrect,
    emojiButton,
    emojiOpen,
    toggleEmoji,
    insertEmoji,
    dismissEmoji,
  };
}
