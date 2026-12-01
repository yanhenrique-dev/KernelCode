import { useLocale } from "../../../../shared/lib/locale";
import {
  Modal,
  ModalError,
  ModalFooter,
  modalButtonDanger,
  modalButtonGhost,
  modalButtonPrimary,
  modalButtonSecondary,
  modalInput,
} from "../../../../shared/ui/Modal";
import {
  PROFILE_NAME_MAX_CHARS,
  type BackgroundProfile,
} from "../../model/chatBackground/profiles";

type Props = {
  profiles: readonly BackgroundProfile[];
  editingId: string | null;
  editingName: string;
  busy: boolean;
  error: string | null;
  onApply: (profile: BackgroundProfile) => void;
  onRename: () => void;
  onDuplicate: (profile: BackgroundProfile) => void;
  onExport: (profile: BackgroundProfile) => void;
  onDelete: (profile: BackgroundProfile) => void;
  onStartRename: (profile: BackgroundProfile) => void;
  onEditingNameChange: (value: string) => void;
  onCancelRename: () => void;
  onClose: () => void;
};

/** Saved profiles with apply, inline rename, duplicate, export and delete. */
export function ProfileManageDialog({
  profiles,
  editingId,
  editingName,
  busy,
  error,
  onApply,
  onRename,
  onDuplicate,
  onExport,
  onDelete,
  onStartRename,
  onEditingNameChange,
  onCancelRename,
  onClose,
}: Props) {
  const { t } = useLocale();
  return (
    <Modal
      title={t("settings.appearance.chat_background.profiles.manage")}
      description={t(
        "settings.appearance.chat_background.profiles.manage_description",
      )}
      size="md"
      onClose={onClose}
    >
      {profiles.length === 0 ? (
        <p className="px-4 py-8 text-center text-[12px] text-content/45">
          {t("settings.appearance.chat_background.profiles.empty")}
        </p>
      ) : (
        profiles.map((profile) => (
          <div
            key={profile.id}
            className="border-b border-content/5 px-4 py-3 last:border-b-0"
          >
            {editingId === profile.id ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={editingName}
                  maxLength={PROFILE_NAME_MAX_CHARS}
                  aria-label={t(
                    "settings.appearance.chat_background.profiles.rename",
                  )}
                  onChange={(event) =>
                    onEditingNameChange(event.target.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter") onRename();
                    if (event.key === "Escape") onCancelRename();
                  }}
                  className={`${modalInput} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  onClick={onRename}
                  className={modalButtonPrimary}
                >
                  {t("settings.appearance.chat_background.profiles.save_name")}
                </button>
                <button
                  type="button"
                  onClick={onCancelRename}
                  className={modalButtonGhost}
                >
                  {t("settings.appearance.chat_background.profiles.cancel")}
                </button>
              </div>
            ) : (
              <>
                <p className="truncate text-[13px] font-medium text-content">
                  {profile.name}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onApply(profile)}
                    className={modalButtonPrimary}
                  >
                    {t("settings.appearance.chat_background.profiles.apply")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartRename(profile)}
                    className={modalButtonSecondary}
                  >
                    {t("settings.appearance.chat_background.profiles.rename")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicate(profile)}
                    className={modalButtonSecondary}
                  >
                    {t("settings.appearance.chat_background.profiles.duplicate")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onExport(profile)}
                    disabled={busy}
                    className={modalButtonSecondary}
                  >
                    {t("settings.appearance.chat_background.profiles.export")}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(profile)}
                    className={modalButtonDanger}
                  >
                    {t("settings.appearance.chat_background.profiles.delete")}
                  </button>
                </div>
              </>
            )}
          </div>
        ))
      )}
      {error ? (
        <div className="px-4 py-3">
          <ModalError>{error}</ModalError>
        </div>
      ) : null}
      <ModalFooter>
        <button type="button" onClick={onClose} className={modalButtonGhost}>
          {t("settings.common.close")}
        </button>
      </ModalFooter>
    </Modal>
  );
}
