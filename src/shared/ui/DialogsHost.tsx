import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  dialogsCurrent,
  dialogsSettle,
  dialogsSubscribe,
} from "../lib/dialogs";
import { useLocale } from "../lib/locale";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonDanger,
  modalButtonGhost,
  modalButtonPrimary,
} from "./Modal";
import { sharedUiCopy } from "./uiCopy";

/**
 * The single host for the shared confirm/alert dialogs (shared/lib/dialogs),
 * mounted once at the app root. Every `confirmAction`/`showError` call site
 * resolves through this Modal, so the app's theme, language and button
 * vocabulary replace the OS sheet everywhere.
 */
export function DialogsHost() {
  const { t } = useLocale();
  const copy = sharedUiCopy(t);
  const request = useSyncExternalStore(dialogsSubscribe, dialogsCurrent);
  const choice = useRef(false);
  const closeSignal = useRef<(() => void) | null>(null);
  // Each new dialog starts undecided; Escape then settles as a cancel.
  useEffect(() => {
    choice.current = false;
  }, [request?.id]);
  if (!request) return null;
  const settle = (value: boolean) => {
    choice.current = value;
    closeSignal.current?.();
  };
  const destructive = request.mode === "confirm" && request.kind === "warning";
  const title =
    request.title ??
    (request.mode === "confirm" ? copy.confirmTitle() : copy.alertTitle());
  return (
    <Modal
      title={title}
      size="sm"
      onClose={() => void dialogsSettle(choice.current)}
      closeSignal={closeSignal}
    >
      <ModalBody>
        {request.kind === "error" ? (
          <ModalError>{request.text}</ModalError>
        ) : (
          <p className="text-[13px] leading-[1.6] text-content/75">
            {request.text}
          </p>
        )}
      </ModalBody>
      <ModalFooter>
        {request.mode === "confirm" ? (
          <button
            type="button"
            onClick={() => settle(false)}
            className={modalButtonGhost}
          >
            {request.cancelLabel ?? copy.cancel()}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => settle(true)}
          className={destructive ? modalButtonDanger : modalButtonPrimary}
        >
          {request.okLabel ??
            (request.mode === "confirm" ? copy.confirmOk() : copy.alertOk())}
        </button>
      </ModalFooter>
    </Modal>
  );
}
