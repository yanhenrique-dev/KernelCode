import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { MentionToken } from "../../files/model/fileMentions";
import { resizeComposer, restoreComposerSize } from "../model/composerResize";
import { consumeQuoteRequest, type QuoteRequest } from "../model/quoteDraft";
import type { Attachment } from "../model/session";
import { replaceComposerText } from "./composerTextEdit";

type Options = {
  ref: RefObject<HTMLTextAreaElement | null>;
  initialDraft?: string;
  draftResetToken?: number;
  onDraftChange?: (text: string) => void;
  quoteRequest?: QuoteRequest;
  onQuoteRequestConsumed?: (id: number) => void;
  attachmentsRef: RefObject<Attachment[]>;
  hasInitialAttachments: boolean;
  /** An inbox, note or handoff card keeps the composer non-empty by itself. */
  hasCard: boolean;
  enabled: boolean;
  setMention: (value: MentionToken | null) => void;
  /** Clears slash, mention and skill-creation state after a quote lands. */
  onQuoteApplied: () => void;
};

/**
 * The composer text and its mirrors: the mount value, value-based send state,
 * first placement, quote requests, and the reset token that discards a send.
 */
export function useComposerDraft({
  ref,
  initialDraft,
  draftResetToken,
  onDraftChange,
  quoteRequest,
  onQuoteRequestConsumed,
  attachmentsRef,
  hasInitialAttachments,
  hasCard,
  enabled,
  setMention,
  onQuoteApplied,
}: Options) {
  const consumedQuoteId = useRef<number | null>(null);
  const draftRevisionRef = useRef(0);
  const draftResetTokenRef = useRef(draftResetToken);
  const positionedInitialDraft = useRef(false);
  const [draft, setDraft] = useState(initialDraft ?? "");
  // React rewrites a textarea's text node whenever defaultValue changes, and
  // WebKit then resets the field, committing any IME composition. Parents
  // re-render with the latest draft (remote sessions on every poll), so keep
  // the mount-time value; the effect below applies later changes.
  const [mountDraft] = useState(initialDraft);
  const [hasValue, setHasValue] = useState(
    () =>
      (initialDraft ?? "").trim().length > 0 ||
      hasInitialAttachments ||
      hasCard,
  );
  const [draftResetCount, setDraftResetCount] = useState(0);

  const syncHasValue = useCallback(
    (text: string, files: Attachment[]) => {
      setHasValue(text.trim().length > 0 || files.length > 0 || hasCard);
    },
    [hasCard],
  );

  const insertDraftText = useCallback(
    (text: string) => {
      draftRevisionRef.current += 1;
      setDraft(text);
      syncHasValue(text, attachmentsRef.current);
      setMention(null);
    },
    [attachmentsRef, setMention, syncHasValue],
  );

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
  }, [initialDraft, ref]);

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
  }, [enabled, ref]);

  useEffect(() => {
    onDraftChange?.(draft);
  }, [draft, onDraftChange]);

  useEffect(() => {
    syncHasValue(ref.current?.value ?? "", attachmentsRef.current);
  }, [attachmentsRef, hasCard, ref, syncHasValue]);

  useEffect(() => {
    if (
      draftResetToken == null ||
      draftResetTokenRef.current === draftResetToken
    ) {
      return;
    }
    draftResetTokenRef.current = draftResetToken;
    draftRevisionRef.current += 1;
    if (ref.current) {
      ref.current.value = "";
      ref.current.style.height = "auto";
    }
    setDraft("");
    onDraftChange?.("");
    syncHasValue("", attachmentsRef.current);
    // The overlay, mode and MCP state belong to sibling hooks; the count lets
    // the composer reset them once its draft is already clean.
    setDraftResetCount((count) => count + 1);
  }, [
    attachmentsRef,
    draftResetToken,
    onDraftChange,
    ref,
    syncHasValue,
  ]);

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
      onQuoteApplied();
      el.focus();
    }
    onQuoteRequestConsumed?.(quoteRequest.id);
  }, [
    attachmentsRef,
    onQuoteApplied,
    onQuoteRequestConsumed,
    quoteRequest,
    ref,
    syncHasValue,
  ]);

  return {
    draft,
    setDraft,
    mountDraft,
    hasValue,
    syncHasValue,
    draftRevisionRef,
    draftResetCount,
    insertDraftText,
  };
}
