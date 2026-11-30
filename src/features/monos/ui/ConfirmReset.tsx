import { useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonDanger,
  modalButtonGhost,
} from "../../../shared/ui/Modal";
import { useLocale } from "../../../shared/lib/locale";

/** A destructive reset that asks first, then reports a failure in place. */
export function ConfirmReset({
  label,
  title,
  body,
  kept,
  failure,
  onConfirm,
  children,
}: {
  /** The confirm button, and what the trigger says. */
  label: string;
  title: string;
  body: string;
  /** What survives, said separately so it reads as reassurance. */
  kept: string;
  failure: string;
  onConfirm: () => Promise<void>;
  /** The trigger; focus returns to `ref` when the dialog closes. */
  children: (
    open: () => void,
    ref: RefObject<HTMLButtonElement | null>,
  ) => ReactNode;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const running = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    if (running.current) return;
    setConfirming(false);
    trigger.current?.focus();
  };
  const reset = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
      setConfirming(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return (
    <>
      {children(() => {
        setError(undefined);
        setConfirming(true);
      }, trigger)}
      {confirming ? (
        <Modal title={title} size="sm" onClose={close}>
          <ModalBody>
            <p className="text-[13px] leading-[1.55] text-content/70">
              {body}
            </p>
            <p className="text-[12px] leading-[1.55] text-content/50">
              {kept}
            </p>
            {error ? <ModalError>{`${failure} ${error}`}</ModalError> : null}
          </ModalBody>
          <ModalFooter>
            <button
              type="button"
              disabled={busy}
              onClick={close}
              className={modalButtonGhost}
            >
              {t("settings.worktrees.cancel")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void reset()}
              className={modalButtonDanger}
            >
              {busy ? t("mono.reset.resetting") : label}
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
    </>
  );
}
