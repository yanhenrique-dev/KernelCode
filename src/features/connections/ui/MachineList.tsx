import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { Internet, Trash2 } from "../../../shared/ui/icons";
import type { RemoteMachine } from "../model/protocol";
import { CONNECTIONS_BUTTON } from "./connectionsSettingsStyles";

type Props = {
  machines: RemoteMachine[];
  loaded: boolean;
  machinesError: string | null;
  /** The add form owns the empty space until the user closes it. */
  adding: boolean;
  status: Record<string, LocaleKey>;
  needsUpdate: Record<string, boolean>;
  busy: boolean;
  removingId?: string;
  revoking: boolean;
  onReconnect: (
    machine?: RemoteMachine,
    upgrade?: boolean,
  ) => Promise<void>;
  onRemoveRequest: (machineId: string) => void;
  onCancelRemove: () => void;
  onRemove: (machine: RemoteMachine, revoke: boolean) => Promise<void>;
};

/** The saved machines, their live status and the inline removal confirmation. */
export function MachineList({
  machines,
  loaded,
  machinesError,
  adding,
  status,
  needsUpdate,
  busy,
  removingId,
  revoking,
  onReconnect,
  onRemoveRequest,
  onCancelRemove,
  onRemove,
}: Props) {
  const { t } = useLocale();
  return machines.length > 0 ? (
    <div className="divide-y divide-stroke overflow-hidden rounded-xl border border-stroke">
      {machines.map((machine) => (
        <div key={machine.id}>
          <div className="flex items-center gap-3 px-4 py-4">
            <Internet className="size-5 shrink-0 text-content/45" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium">
                {machine.name}
              </div>
              <div className="mt-1 truncate text-[12px] text-content/45">
                {machine.ssh
                  ? machine.ssh.port
                    ? t("conn.ssh_target_port", {
                        target: machine.ssh.target,
                        port: machine.ssh.port,
                      })
                    : t("conn.ssh_target", { target: machine.ssh.target })
                  : machine.endpoint}
              </div>
              <div className="mt-1 text-[12px] text-content/50" role="status">
                {t(status[machine.id] ?? "conn.status.checking")}
              </div>
              {status[machine.id] === "conn.status.identity_changed" ? (
                <div className="mt-1 text-[11px] text-red-300/80">
                  {t("conn.identity_changed_hint")}
                </div>
              ) : null}
              {machine.ssh && needsUpdate[machine.id] ? (
                <div className="mt-1 text-[11px] text-content/45">
                  {t("conn.update_warning")}
                </div>
              ) : null}
            </div>
            {machine.ssh && (
              <div className="flex shrink-0 items-center gap-2">
                {needsUpdate[machine.id] ? (
                  <button
                    className={CONNECTIONS_BUTTON}
                    disabled={busy}
                    title={t("conn.update_host_title")}
                    onClick={() => void onReconnect(machine, true)}
                  >
                    {t("conn.update_host")}
                  </button>
                ) : null}
                <button
                  className={CONNECTIONS_BUTTON}
                  disabled={busy}
                  onClick={() => void onReconnect(machine)}
                >
                  {t("conn.reconnect")}
                </button>
              </div>
            )}
            <button
              disabled={busy || revoking}
              className="rounded p-2 text-content/40 hover:bg-selection hover:text-content disabled:opacity-40"
              aria-label={t("conn.remove_aria", { name: machine.name })}
              title={t("conn.remove_title")}
              onClick={() => onRemoveRequest(machine.id)}
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
          {removingId === machine.id && (
            <div
              role="group"
              aria-label={t("conn.remove_confirm_aria", {
                name: machine.name,
              })}
              className="flex flex-col gap-3 border-t border-stroke bg-content/3 px-4 py-4 text-[12px] leading-relaxed text-content/60"
            >
              <p className="text-[13px] font-medium text-content">
                {t("conn.remove_confirm_title", { name: machine.name })}
              </p>
              <p>{t("conn.remove_desc1")}</p>
              <p>{t("conn.remove_desc2")}</p>
              <p>
                {t("conn.stop_host_a")}{" "}
                <code className="rounded bg-content/10 px-1">
                  ~/.kernelcode-host/bin/kernelcode-host service uninstall
                </code>{" "}
                {t("conn.stop_host_c")}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  className={CONNECTIONS_BUTTON}
                  disabled={revoking}
                  onClick={() => void onRemove(machine, true)}
                >
                  {t("conn.revoke_remove")}
                </button>
                <button
                  className={CONNECTIONS_BUTTON}
                  disabled={revoking}
                  onClick={() => void onRemove(machine, false)}
                >
                  {t("conn.remove_desktop_only")}
                </button>
                <button
                  className="px-3 py-2 text-[13px] text-content/50"
                  disabled={revoking}
                  onClick={onCancelRemove}
                >
                  {t("settings.common.cancel")}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  ) : loaded && machinesError ? (
    <p
      role="alert"
      className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-300"
    >
      {t("conn.machines_error", { detail: machinesError })}
    </p>
  ) : loaded && !adding ? (
    <div className="rounded-xl border border-dashed border-content/15 px-5 py-8 text-center text-[13px] text-content/45">
      {t("conn.empty")}
    </div>
  ) : null;
}
