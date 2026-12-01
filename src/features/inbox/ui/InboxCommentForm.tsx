import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { X } from "../../../shared/ui/icons";
import { MOD } from "../../../platform/tauri/platform";
import { useLocale } from "../../../shared/lib/locale";
import type { InboxReplyTarget } from "../model/inboxReply";

export function InboxCommentForm({
  replyTo,
  posting,
  error,
  onCancelReply,
  onSubmit,
}: {
  replyTo: InboxReplyTarget | null;
  posting: boolean;
  error: string | null;
  onCancelReply: () => void;
  onSubmit: (body: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const canPost = draft.trim().length > 0 && !posting;
  const fieldHint = replyTo
    ? t("inbox.comments.write_reply", { mod: MOD })
    : t("inbox.comments.write_comment", { mod: MOD });

  useEffect(() => {
    if (!replyTo) return;
    field.current?.focus();
  }, [replyTo]);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const submit = async () => {
    const body = draft.trim();
    if (!body || posting) return;
    try {
      await onSubmit(body);
      setDraft("");
    } catch {
      // Parent keeps the error next to the button.
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    void submit();
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  return (
    <form
      onSubmit={onFormSubmit}
      className="flex flex-col gap-2 border-t border-stroke pt-5"
    >
      {replyTo ? (
        <div className="flex items-center gap-2 text-[12px] text-content/50">
          <span className="min-w-0 truncate">
            {t("inbox.comments.replying_to", {
              author: replyTo.author || t("inbox.comments.comment_fallback"),
            })}
          </span>
          <button
            type="button"
            title={t("inbox.comments.cancel_reply")}
            aria-label={t("inbox.comments.cancel_reply")}
            onClick={onCancelReply}
            className="grid size-5 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
          >
            <X aria-hidden className="size-3" strokeWidth={1.75} />
          </button>
        </div>
      ) : null}
      <div className="rounded-md border border-content/10 bg-content/5 focus-within:border-content/20">
        <textarea
          ref={field}
          rows={2}
          value={draft}
          disabled={posting}
          placeholder={fieldHint}
          aria-label={fieldHint}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          className="max-h-40 w-full resize-none overflow-y-auto bg-transparent px-3 py-2 text-[13px] leading-5 text-content outline-none placeholder:text-content/35 disabled:opacity-40"
        />
        <div className="flex items-center justify-end px-2 pb-2">
          <button
            type="submit"
            disabled={!canPost}
            className="inline-flex h-7 items-center rounded-md bg-content px-3 text-[12px] text-background-base hover:bg-content/80 disabled:cursor-default disabled:opacity-40"
          >
            {posting
              ? t("inbox.comments.posting")
              : replyTo
                ? t("inbox.comments.reply")
                : t("inbox.comments.comment")}
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-[12px] text-red-400/90">
          {error}
        </p>
      ) : null}
    </form>
  );
}
