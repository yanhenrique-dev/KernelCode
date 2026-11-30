import { save } from "../../../platform/tauri/dialogs";
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { copyMessage } from "../../../platform/tauri/clipboard";
import { savePngImage } from "../../../platform/tauri/fs";
import { useLocale } from "../../../shared/lib/locale";
import {
  Check,
  Copy,
  FilePlusCorner,
  ImageDownload,
} from "../../../shared/ui/icons";
import type { Attachment } from "../model/session";
import { playCue } from "../../settings/model/sounds";
import { exportMessageAsPng, splitPngDataUrl } from "./messageImageExport";

type AsyncActionButtonProps = {
  /** Accessible name and tooltip while idle and after the confirmation expires. */
  label: string;
  /** Accessible name and tooltip after the action succeeds. */
  successLabel: string;
  /** Accessible name while the action runs, when it differs from `label`. */
  pendingLabel?: string;
  icon: ReactNode;
  className: string;
  /** Values whose change returns the button to idle. */
  resetKey: readonly unknown[];
  /** Text shown before the thrown message, matching the original alert copy. */
  errorPrefix?: string;
  /** Saved notes never stopped propagation; keep that click behavior. */
  stopPropagation?: boolean;
  /** Resolve true after the action lands, false when the user cancels it. */
  run: () => boolean | Promise<boolean>;
};

function AsyncActionButton({
  label,
  successLabel,
  pendingLabel,
  icon,
  className,
  resetKey,
  errorPrefix,
  stopPropagation = true,
  run,
}: AsyncActionButtonProps) {
  const [pending, setPending] = useState(false);
  const [succeeded, setSucceeded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const previousResetKey = useRef(resetKey);

  // A fresh key array every render is compared by value, not by identity.
  useEffect(() => {
    const previous = previousResetKey.current;
    const changed =
      previous.length !== resetKey.length ||
      previous.some((value, index) => !Object.is(value, resetKey[index]));
    if (!changed) return;
    previousResetKey.current = resetKey;
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setSucceeded(false);
    setError(null);
  }, [resetKey]);

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );

  return (
    <>
      <button
        type="button"
        disabled={pending}
        title={succeeded ? successLabel : label}
        aria-label={
          pending && pendingLabel
            ? pendingLabel
            : succeeded
              ? successLabel
              : label
        }
        className={className}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          if (stopPropagation) event.stopPropagation();
          setError(null);
          setSucceeded(false);
          setPending(true);
          void (async () => {
            try {
              if (!(await run())) return;
              setSucceeded(true);
              if (timer.current != null) window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => setSucceeded(false), 2000);
            } catch (cause: unknown) {
              setError(cause instanceof Error ? cause.message : String(cause));
            } finally {
              setPending(false);
            }
          })();
        }}
      >
        {succeeded ? (
          <Check aria-hidden className="size-3.5" strokeWidth={1.75} />
        ) : (
          icon
        )}
      </button>
      {error && (
        <span role="alert" className="max-w-xs text-xs text-content/70">
          {errorPrefix ? `${errorPrefix} ${error}` : error}
        </span>
      )}
    </>
  );
}

/** Render the turn to a PNG and save it where the user picks in the OS dialog. */
export function SaveImageButton({ turnId }: { turnId: string }) {
  const { t } = useLocale();

  return (
    <AsyncActionButton
      label={t("transcript.save_image")}
      successLabel={t("transcript.image_saved")}
      pendingLabel={t("transcript.save_image.saving")}
      icon={<ImageDownload aria-hidden className="size-3.5" strokeWidth={1.75} />}
      className="-ml-1 rounded-md p-1.5 text-content/40 hover:bg-content/8 hover:text-content/70"
      resetKey={[turnId]}
      run={async () => {
        const cleanups: Array<() => void> = [];
        try {
          const source = document.querySelector<HTMLElement>(
            `[data-transcript-turn="${CSS.escape(turnId)}"]`,
          );
          if (!source) throw new Error(t("transcript.save_image.missing"));
          const { dataUrl, cleanup } = await exportMessageAsPng(source);
          cleanups.push(cleanup);
          const path = await save({
            defaultPath: `message-${turnId}.png`,
            filters: [{ name: "PNG", extensions: ["png"] }],
          });
          if (path == null) return false;
          await savePngImage(path, splitPngDataUrl(dataUrl));
          playCue("copy");
          return true;
        } finally {
          for (const cleanup of cleanups) cleanup();
        }
      }}
    />
  );
}

export function CopyTurnButton({
  text,
  attachments,
  label,
}: {
  text: string;
  attachments?: Attachment[];
  label?: string;
}) {
  const { t } = useLocale();
  const buttonLabel = label ?? t("transcript.copy_response");

  return (
    <AsyncActionButton
      label={buttonLabel}
      successLabel={t("transcript.copied")}
      icon={<Copy aria-hidden className="size-3.5" strokeWidth={1.75} />}
      className="-ml-1 rounded-md p-1 text-content/40 hover:bg-content/8 hover:text-content/70"
      resetKey={[text, attachments]}
      errorPrefix={t("transcript.copy_failed")}
      run={async () => {
        playCue("copy");
        await copyMessage(text, attachments);
        return true;
      }}
    />
  );
}

export function SaveNoteButton({
  text,
  onSave,
}: {
  text: string;
  onSave: (text: string) => void | Promise<void>;
}) {
  const { t } = useLocale();

  return (
    <AsyncActionButton
      label={t("transcript.save_note")}
      successLabel={t("transcript.saved_note")}
      icon={<FilePlusCorner aria-hidden className="size-3.5" strokeWidth={1.75} />}
      className="rounded-md p-1 text-content/40 hover:bg-content/8 hover:text-content/70"
      resetKey={[text]}
      errorPrefix={t("transcript.save_note_failed")}
      stopPropagation={false}
      run={async () => {
        await onSave(text);
        playCue("copy");
        return true;
      }}
    />
  );
}
