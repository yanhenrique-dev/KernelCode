import { useEffect, useSyncExternalStore } from "react";
import { useLocale } from "../../shared/lib/locale";
import {
  Modal,
  ModalBody,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
  modalButtonSecondary,
} from "../../shared/ui/Modal";
import {
  ackCloseConfirm,
  closeConfirmRequest,
  subscribeCloseConfirm,
} from "../model/closeConfirm";

/** The in-app replacement for the GTK confirm shown when closing a busy window. */
export function CloseWindowDialog() {
  const { t } = useLocale();
  const request = useSyncExternalStore(subscribeCloseConfirm, closeConfirmRequest);
  const id = request?.id;

  useEffect(() => {
    if (id !== undefined) ackCloseConfirm(id);
  }, [id]);

  if (!request) return null;
  return (
    <Modal
      title={t("lifecycle.close_title")}
      size="sm"
      onClose={() => request.settle("cancel")}
    >
      <ModalBody>
        <p className="text-[12.5px] leading-[1.55] text-content/60">
          {request.message}
        </p>
        <p className="mt-2 text-[12px] leading-[1.5] text-content/45">
          {t("lifecycle.close_background_hint")}
        </p>
      </ModalBody>
      <ModalFooter>
        <button
          type="button"
          className={modalButtonGhost}
          onClick={() => request.settle("cancel")}
        >
          {t("settings.common.cancel")}
        </button>
        <button
          type="button"
          className={modalButtonSecondary}
          onClick={() => request.settle("quit")}
        >
          {t("lifecycle.close_interrupt")}
        </button>
        <button
          type="button"
          className={modalButtonPrimary}
          onClick={() => request.settle("background")}
        >
          {t("lifecycle.close_background")}
        </button>
      </ModalFooter>
    </Modal>
  );
}
