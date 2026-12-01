import { useLocale } from "../../../../shared/lib/locale";
import { SecondaryButton } from "../../../../shared/ui/SecondaryButton";
import { Row } from "../controls";
import { ProfileManageDialog } from "./ProfileManageDialog";
import { ProfileSaveDialog } from "./ProfileSaveDialog";
import { ProfileScheduleRows } from "./ProfileScheduleRows";
import { useProfileActions } from "./useProfileActions";

/** Save, apply and schedule whole backgrounds. The image travels with an
 * exported profile, so the same file opens on another machine. */
export function ProfilesTab({
  onApplied,
  hasBackground,
}: {
  onApplied: () => void;
  hasBackground: boolean;
}) {
  const { t } = useLocale();
  const actions = useProfileActions(onApplied);
  const { store, error, busy, saveOpen, manageOpen } = actions;
  const hasProfiles = store.profiles.length > 0;
  const closeSave = () => {
    actions.setSaveOpen(false);
    actions.clearError();
  };
  const closeManage = () => {
    actions.setManageOpen(false);
    actions.clearError();
  };

  return (
    <>
      <Row
        label={t("settings.appearance.chat_background.profiles.label")}
        description={t(
          hasBackground
            ? "settings.appearance.chat_background.profiles.description"
            : "settings.appearance.chat_background.profiles.description_empty",
        )}
      >
        <SecondaryButton
          onClick={() => {
            actions.clearError();
            actions.setSaveOpen(true);
          }}
          disabled={busy || !hasBackground}
        >
          {t("settings.appearance.chat_background.profiles.save_profile")}
        </SecondaryButton>
        <SecondaryButton
          onClick={() => void actions.onImport()}
          disabled={busy}
        >
          {t("settings.appearance.chat_background.profiles.import")}
        </SecondaryButton>
      </Row>
      <Row
        label={t("settings.appearance.chat_background.profiles.saved")}
        description={t(
          hasProfiles
            ? "settings.appearance.chat_background.profiles.saved_description"
            : "settings.appearance.chat_background.profiles.saved_empty",
        )}
      >
        <SecondaryButton
          onClick={() => {
            actions.clearError();
            actions.setManageOpen(true);
          }}
          disabled={!hasProfiles}
        >
          {t("settings.appearance.chat_background.profiles.manage")}
        </SecondaryButton>
      </Row>
      <ProfileScheduleRows
        profiles={store.profiles}
        schedule={store.schedule}
        onSchedule={actions.onSchedule}
      />
      {error && !saveOpen && !manageOpen ? (
        <div
          role="alert"
          className="border-t border-content/5 px-4 py-2 text-[12px] text-red-400"
        >
          {error}
        </div>
      ) : null}
      {saveOpen ? (
        <ProfileSaveDialog
          name={actions.name}
          busy={busy}
          error={error}
          onNameChange={actions.setName}
          onSave={() => void actions.onSaveCurrent()}
          onClose={closeSave}
        />
      ) : null}
      {manageOpen ? (
        <ProfileManageDialog
          profiles={store.profiles}
          editingId={actions.editingId}
          editingName={actions.editingName}
          busy={busy}
          error={error}
          onApply={actions.onApply}
          onRename={actions.onRename}
          onDuplicate={actions.onDuplicate}
          onExport={(profile) => void actions.onExport(profile)}
          onDelete={(profile) => void actions.onDelete(profile)}
          onStartRename={actions.startRename}
          onEditingNameChange={actions.setEditingName}
          onCancelRename={actions.cancelRename}
          onClose={closeManage}
        />
      ) : null}
    </>
  );
}
