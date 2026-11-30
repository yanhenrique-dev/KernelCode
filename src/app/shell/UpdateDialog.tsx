import { useState } from "react";
import { Loader } from "../../shared/ui/icons";
import { Modal } from "../../shared/ui/Modal";
import { SecondaryButton } from "../../shared/ui/SecondaryButton";
import { useLocale } from "../../shared/lib/locale";
import {
  installPendingUpdate,
  packageManagerHint,
  type UpdaterSnapshot,
} from "../../features/settings/data/updater";
import { WhatsNewBody } from "./WhatsNewDialog";
import {
  closeUpdateDialog,
  setUpdateDialog,
  useUpdateDialog,
} from "../../features/settings/model/updateDialog";

/** The in-app surface for a manual update check and its install progress. */
export function UpdateDialogHost() {
  const snapshot = useUpdateDialog();
  if (!snapshot) return null;
  return <UpdateDialog snapshot={snapshot} />;
}

function UpdateDialog({ snapshot }: { snapshot: UpdaterSnapshot }) {
  const { t } = useLocale();
  const [installing, setInstalling] = useState(false);

  const install = () => {
    if (installing) return;
    setInstalling(true);
    void installPendingUpdate((next) => setUpdateDialog(next))
      // A failure before the updater's own try (reading the version) rejects
      // without publishing a snapshot; keep the dialog usable either way.
      .catch(() => undefined)
      .finally(() => {
        setInstalling(false);
      });
  };

  const close = () => closeUpdateDialog();
  const available = snapshot.phase === "available";
  const downloading = snapshot.phase === "downloading";

  return (
    <Modal
      onClose={close}
      title={t("updater.dialog.heading")}
      description={`KernelCode ${snapshot.currentVersion}`}
      size="md"
    >
      <div className="flex flex-col gap-3 px-5 py-4">
        {available ? (
          <>
            <p className="text-[13px] text-content/80">
              {t("settings.general.update.available", {
                availableVersion: snapshot.availableVersion ?? "",
              })}
            </p>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-content/10 bg-content/[0.03]">
              <WhatsNewBody version={snapshot.availableVersion ?? ""} />
            </div>
          </>
        ) : downloading ? (
          <p className="flex items-center gap-2 text-[13px] text-content/75">
            <Loader className="size-3.5 animate-spin" aria-hidden />
            {snapshot.progress != null
              ? t("settings.general.update.downloading", {
                  progress: snapshot.progress,
                })
              : t("settings.general.update.downloading_pending")}
          </p>
        ) : snapshot.phase === "checking" ? (
          <p className="flex items-center gap-2 text-[13px] text-content/75">
            <Loader className="size-3.5 animate-spin" aria-hidden />
            {t("settings.general.update.checking")}
          </p>
        ) : snapshot.phase === "current" ? (
          <p className="text-[13px] text-content/75">
            {t("updater.dialog.latest")}
          </p>
        ) : snapshot.phase === "error" ? (
          <p className="whitespace-pre-wrap break-words text-[13px] text-red-300">
            {snapshot.availableVersion
              ? t("updater.dialog.install_failed", {
                  error: snapshot.error ?? "",
                })
              : t("updater.dialog.check_failed", {
                  error: snapshot.error ?? "",
                })}
          </p>
        ) : snapshot.packageManaged ? (
          <p className="whitespace-pre-wrap break-words text-[13px] text-content/75">
            {packageManagerHint(snapshot.packageManaged, t)}
          </p>
        ) : snapshot.reason === "not_configured" ? (
          <p className="text-[13px] text-content/75">
            {t("updater.dialog.not_configured")}
          </p>
        ) : snapshot.reason === "not_available" ? (
          <p className="text-[13px] text-content/75">
            {t("updater.dialog.not_available")}
          </p>
        ) : (
          <p className="text-[13px] text-content/75">
            {t("settings.general.update.idle")}
          </p>
        )}
        <div className="flex items-center justify-end gap-2 pt-1">
          <SecondaryButton onClick={close} disabled={downloading}>
            {t("menu.tab.close")}
          </SecondaryButton>
          {available ? (
            <SecondaryButton onClick={install} disabled={installing}>
              {installing ? (
                <Loader className="size-3.5 animate-spin" aria-hidden />
              ) : null}
              {t("settings.general.update.download")}
            </SecondaryButton>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
