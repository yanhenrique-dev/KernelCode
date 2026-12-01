import { useEffect, useRef, useState } from "react";

import { useLocale } from "../../../shared/lib/locale";
import { ArrowDownCircle, Loader, RefreshCw } from "../../../shared/ui/icons";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  installPendingUpdate,
  packageManagedInstall,
  packageManagerHint,
  readAppVersion,
  runUpdateFlow,
  type UpdaterSnapshot,
} from "../data/updater";
import { openUpdateDialog } from "../model/updateDialog";
import { Group, Row } from "./controls";

/**
 * Version and update controls. The row reports the live updater snapshot and
 * opens the What's New dialog, while installs stay behind the updater flow.
 */
export function GeneralUpdateSection({
  onOpenWhatsNew,
}: {
  onOpenWhatsNew: (version: string) => void;
}) {
  const { t } = useLocale();

  return (
    <Group title={t("settings.general.about.title")}>
      <UpdateRow onOpenWhatsNew={onOpenWhatsNew} />
    </Group>
  );
}

function UpdateRow({
  onOpenWhatsNew,
}: {
  onOpenWhatsNew: (version: string) => void;
}) {
  const { t } = useLocale();
  const mountedRef = useRef(true);
  const [snapshot, setSnapshot] = useState<UpdaterSnapshot>({
    phase: "idle",
    currentVersion: "…",
  });

  useEffect(() => {
    // StrictMode replays this setup after its cleanup; without resetting here
    // the updater's progress reports would be dropped in development.
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Progress from the updater flow may land after the page unmounted; drop it
  // silently instead of setting state on a dead component.
  const report = (next: UpdaterSnapshot) => {
    if (mountedRef.current) setSnapshot(next);
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.all([readAppVersion(), packageManagedInstall()])
      .then(([currentVersion, packageManaged]) => {
        if (cancelled) return;
        setSnapshot((current) => ({
          ...current,
          currentVersion,
          packageManaged: packageManaged ?? undefined,
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const busy =
    snapshot.phase === "checking" || snapshot.phase === "downloading";
  const hasUpdate = snapshot.phase === "available";

  const onClick = async () => {
    if (busy) return;
    if (hasUpdate) {
      await installPendingUpdate(report);
      return;
    }
    openUpdateDialog(await runUpdateFlow(true, report));
  };

  const status =
    snapshot.phase === "available"
      ? t("settings.general.update.available", {
          availableVersion: snapshot.availableVersion ?? "",
        })
      : snapshot.phase === "downloading"
        ? snapshot.progress != null
          ? t("settings.general.update.downloading", {
              progress: snapshot.progress,
            })
          : t("settings.general.update.downloading_pending")
        : snapshot.phase === "checking"
          ? t("settings.general.update.checking")
          : snapshot.phase === "current"
            ? t("settings.general.update.current")
            : snapshot.phase === "error"
              ? (snapshot.error ?? t("settings.general.update.failed"))
              : snapshot.reason === "not_configured"
                ? t("updater.dialog.not_configured")
                : snapshot.reason === "not_available"
                  ? t("updater.dialog.not_available")
                  : snapshot.packageManaged
                    ? packageManagerHint(snapshot.packageManaged, t)
                    : t("settings.general.update.idle");

  return (
    <Row
      id="update"
      label={
        <span className="flex items-baseline gap-2">
          {t("settings.general.update.label")}
          <span className="font-mono text-[12px] text-content/45">
            {snapshot.currentVersion}
          </span>
        </span>
      }
      description={status}
    >
      <div className="flex items-center gap-2">
        <SecondaryButton
          onClick={() => onOpenWhatsNew(snapshot.currentVersion)}
          disabled={snapshot.currentVersion === "…"}
        >
          {t("settings.general.update.whats_new")}
        </SecondaryButton>
        <SecondaryButton onClick={() => void onClick()} disabled={busy}>
          {busy ? (
            <Loader className="size-3.5 animate-spin" aria-hidden />
          ) : hasUpdate ? (
            <ArrowDownCircle className="size-3.5 text-accent" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" strokeWidth={1.75} aria-hidden />
          )}
          {hasUpdate
            ? t("settings.general.update.download")
            : t("settings.general.update.check")}
        </SecondaryButton>
      </div>
    </Row>
  );
}
