import { useLocale } from "../../../shared/lib/locale";
import { OPEN_CONNECTIONS_EVENT } from "../data/remoteConnectionBridge";

export function RemoteSessionFallback({
  project,
  loaded,
  error,
}: {
  project: boolean;
  loaded: boolean;
  error: string | null;
}) {
  const { t } = useLocale();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-[13px] text-content/60">
        {!project
          ? t("conn.project_missing")
          : error
            ? t("conn.machines_error", { detail: error })
            : loaded
              ? t("conn.machine_offline")
              : t("conn.machine_connecting")}
      </p>
      {project && loaded ? (
        <button
          type="button"
          className="rounded-lg bg-selection px-3 py-1.5 text-[12px] hover:bg-selection-hover"
          onClick={() =>
            window.dispatchEvent(new Event(OPEN_CONNECTIONS_EVENT))
          }
        >
          {t("conn.manage_machines")}
        </button>
      ) : null}
    </div>
  );
}
