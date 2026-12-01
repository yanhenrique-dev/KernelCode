import type { KeyboardEvent, RefObject } from "react";
import { isImeComposition } from "../../../shared/lib/keyboard";
import {
  getComposerDraft,
  setComposerDraft,
} from "../../sessions/model/draftCache";
import type { Attachment } from "../../sessions/model/session";

type Params = {
  sessionId: string;
  enabled: boolean;
  onSubmit: (
    text: string,
    attachments: Attachment[],
  ) => boolean | void | Promise<boolean | void>;
  textRef: RefObject<string>;
  attachmentsRef: RefObject<Attachment[]>;
  pendingReadsRef: RefObject<number>;
  readGeneration: RefObject<number>;
  submittingRef: RefObject<boolean>;
  setSubmitting: (submitting: boolean) => void;
  update: (text: string) => void;
  clearAttachments: () => void;
  setDropError: (message: string | null) => void;
};

/**
 * Turns the draft into a submitted message. A synchronous rejection keeps the
 * text and files; an asynchronous one also blocks a second Enter until the
 * first delivery settles, then restores the draft when it is refused.
 */
export function useMonoComposerSend({
  sessionId,
  enabled,
  onSubmit,
  textRef,
  attachmentsRef,
  pendingReadsRef,
  readGeneration,
  submittingRef,
  setSubmitting,
  update,
  clearAttachments,
  setDropError,
}: Params) {
  const send = () => {
    if (!enabled || submittingRef.current || pendingReadsRef.current > 0)
      return;
    const message = textRef.current.trim();
    const draft = textRef.current;
    const files = attachmentsRef.current;
    if (!message && !files.length) return;
    const generation = readGeneration.current;
    const clear = (accepted: boolean | void) => {
      if (accepted === false) return;
      if (generation !== readGeneration.current) {
        if (getComposerDraft(sessionId) === draft)
          setComposerDraft(sessionId, "");
        return;
      }
      update("");
      clearAttachments();
      setDropError(null);
    };
    const result = onSubmit(message, files);
    if (result instanceof Promise) {
      submittingRef.current = true;
      setSubmitting(true);
      void result
        .then(clear)
        .catch((reason: unknown) => {
          if (generation === readGeneration.current)
            setDropError(
              reason instanceof Error ? reason.message : String(reason),
            );
        })
        .finally(() => {
          submittingRef.current = false;
          if (generation === readGeneration.current) setSubmitting(false);
        });
    } else clear(result);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      isImeComposition(event.nativeEvent)
    ) {
      return;
    }
    event.preventDefault();
    send();
  };

  return { send, onKeyDown };
}
