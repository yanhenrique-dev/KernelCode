import { useLocale } from "../../../../shared/lib/locale";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
  modalInput,
} from "../../../../shared/ui/Modal";
import { PROFILE_NAME_MAX_CHARS } from "../../model/chatBackground/profiles";

type Props = {
  name: string;
  busy: boolean;
  error: string | null;
  onNameChange: (value: string) => void;
  onSave: () => void;
  onClose: () => void;
};

/** The name prompt for saving the current background as a profile. */
export function ProfileSaveDialog({
  name,
  busy,
  error,
  onNameChange,
  onSave,
  onClose,
}: Props) {
  const { t } = useLocale();
  return (
    <Modal
      title={t("settings.appearance.chat_background.profiles.save_profile")}
      description={t(
        "settings.appearance.chat_background.profiles.save_dialog_description",
      )}
      size="sm"
      onClose={onClose}
    >
      <ModalBody>
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] text-content/60">
            {t("settings.appearance.chat_background.profiles.name_label")}
          </span>
          <input
            type="text"
            autoFocus
            value={name}
            maxLength={PROFILE_NAME_MAX_CHARS}
            placeholder={t(
              "settings.appearance.chat_background.profiles.name_placeholder",
            )}
            onChange={(event) => onNameChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && name.trim() && !busy) onSave();
            }}
            className={`${modalInput} w-full`}
          />
        </label>
        {error ? <ModalError>{error}</ModalError> : null}
      </ModalBody>
      <ModalFooter>
        <button type="button" onClick={onClose} className={modalButtonGhost}>
          {t("settings.appearance.chat_background.profiles.cancel")}
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!name.trim() || busy}
          className={modalButtonPrimary}
        >
          {t("settings.appearance.chat_background.profiles.save")}
        </button>
      </ModalFooter>
    </Modal>
  );
}
