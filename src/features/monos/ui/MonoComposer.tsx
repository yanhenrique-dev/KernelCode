import { useRef, useState, type ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { QuoteRequest } from "../../sessions/model/quoteDraft";
import type { Attachment } from "../../sessions/model/session";
import {
  MonoComposerAttachmentList,
  MonoComposerBox,
  MonoComposerDropError,
  MonoComposerDropOverlay,
  MonoComposerToolbar,
  useMonoComposerLayout,
} from "./MonoComposerLayout";
import {
  MonoComposerInlineControls,
  MonoComposerPlainControls,
  type MonoComposerFieldProps,
} from "./MonoComposerFieldControls";
import { useMonoComposerAttachments } from "./useMonoComposerAttachments";
import { useMonoComposerDraft } from "./useMonoComposerDraft";
import { useMonoComposerSend } from "./useMonoComposerSend";

type Props = {
  sessionId: string;
  name: string;
  enabled?: boolean;
  focusToken?: number;
  quoteRequest?: QuoteRequest;
  onQuoteRequestConsumed?: (id: number) => void;
  onDraftChange?: (text: string) => void;
  /** Returns false when the message wasn't taken, so the draft stays. */
  onSubmit: (
    text: string,
    attachments: Attachment[],
  ) => boolean | void | Promise<boolean | void>;
  onFocus?: () => void;
  /**
   * Sits under the input on the right, like the model and its effort, with
   * attach across from it. Without any, attach and send share the field's
   * line.
   */
  controls?: ReactNode;
  /** Sits beside attach and emoji, on the left under the input. */
  tools?: ReactNode;
};

/**
 * A messaging app's input for the Mono: attach, type, send, whether or not
 * it is mid-reply; Escape stops a reply. Files dropped anywhere on the chat
 * attach here. Attach sits under the input, with any `controls` (the model
 * and its effort) across from it, or beside the field when there are none;
 * permissions and checkout live in the details panel.
 */
export function MonoComposer({
  sessionId,
  name,
  enabled = true,
  focusToken,
  quoteRequest,
  onQuoteRequestConsumed,
  onDraftChange,
  onSubmit,
  onFocus,
  controls,
  tools,
}: Props) {
  const { t } = useLocale();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const inlineMeasure = useRef<HTMLTextAreaElement>(null);
  const inline = !controls;

  const draft = useMonoComposerDraft({
    sessionId,
    enabled,
    focusToken,
    quoteRequest,
    onQuoteRequestConsumed,
    onDraftChange,
    field,
  });
  const attachments = useMonoComposerAttachments({
    t,
    enabled,
    submitting,
    submittingRef,
  });
  const { stacked } = useMonoComposerLayout({
    text: draft.text,
    inline,
    attachmentCount: attachments.attachments.length,
    field,
    inlineMeasure,
  });
  const composerSend = useMonoComposerSend({
    sessionId,
    enabled,
    onSubmit,
    textRef: draft.textRef,
    attachmentsRef: attachments.attachmentsRef,
    pendingReadsRef: attachments.pendingReadsRef,
    readGeneration: attachments.readGeneration,
    submittingRef,
    setSubmitting,
    update: draft.update,
    clearAttachments: attachments.clear,
    setDropError: attachments.setDropError,
  });

  const ready =
    enabled &&
    !submitting &&
    attachments.pendingReads === 0 &&
    (draft.text.trim().length > 0 || attachments.attachments.length > 0);
  const disabled = !enabled || submitting;
  const fieldProps: MonoComposerFieldProps = {
    t,
    name,
    field,
    text: draft.text,
    autocorrect: draft.autocorrect,
    disabled,
    onFocus,
    onChange: draft.update,
    onKeyDown: composerSend.onKeyDown,
    onPaste: attachments.onPaste,
  };

  return (
    <form
      className="mx-auto w-full max-w-4xl shrink-0 p-1.5 pt-0 font-sans"
      onSubmit={(event) => {
        event.preventDefault();
        composerSend.send();
      }}
    >
      <MonoComposerBox box={attachments.box} fileDrag={attachments.fileDrag}>
        {attachments.fileDrag ? <MonoComposerDropOverlay t={t} /> : null}
        {attachments.dropError ? (
          <MonoComposerDropError message={attachments.dropError} />
        ) : null}
        <MonoComposerAttachmentList
          attachments={attachments.attachments}
          onRemove={attachments.remove}
        />
        {inline ? (
          <MonoComposerInlineControls
            {...fieldProps}
            inlineMeasure={inlineMeasure}
            stacked={stacked}
            onAttach={attachments.pick}
            ready={ready}
            pendingReads={attachments.pendingReads}
          />
        ) : (
          <MonoComposerPlainControls
            {...fieldProps}
            ready={ready}
            pendingReads={attachments.pendingReads}
          />
        )}
      </MonoComposerBox>
      {inline ? null : (
        <MonoComposerToolbar
          t={t}
          disabled={disabled}
          onAttach={attachments.pick}
          emojiButton={draft.emojiButton}
          emojiOpen={draft.emojiOpen}
          onToggleEmoji={draft.toggleEmoji}
          onInsertEmoji={draft.insertEmoji}
          onDismissEmoji={draft.dismissEmoji}
          tools={tools}
          controls={controls}
        />
      )}
    </form>
  );
}
