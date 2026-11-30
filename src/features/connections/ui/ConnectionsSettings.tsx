import { invokeCommand } from "../../../platform/tauri/commands";
import { invoke } from "../../../platform/tauri/invoke";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Internet,
  Loader,
  Plus,
  Trash2,
} from "../../../shared/ui/icons";
import {
  connectMachine,
  disconnectMachine,
  refreshRemoteMachines,
  remoteRequest,
  useRemoteMachines,
} from "../model/connections";
import {
  REMOTE_PROVIDERS,
  type HostDescriptor,
  type RemoteMachine,
  type SshSetup,
} from "../model/protocol";

const input =
  "w-full rounded-lg border border-content/15 bg-content/3 px-3 py-2 text-[13px] outline-none focus:border-content/35";
const button =
  "rounded-lg bg-selection px-3 py-2 text-[13px] font-medium hover:bg-selection-hover disabled:opacity-40";

export function ConnectionsSettings() {
  const { t } = useLocale();
  const { machines, loaded, error: machinesError } = useRemoteMachines();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [port, setPort] = useState("");
  const [jobId, setJobId] = useState<string>();
  const [job, setJob] = useState<SshSetup>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [answer, setAnswer] = useState("");
  const [answering, setAnswering] = useState(false);
  const [status, setStatus] = useState<Record<string, LocaleKey>>({});
  const [needsUpdate, setNeedsUpdate] = useState<Record<string, boolean>>({});
  const [updatingMachine, setUpdatingMachine] = useState<string>();
  const [removing, setRemoving] = useState<string>();
  const [revoking, setRevoking] = useState(false);
  const [url, setUrl] = useState("http://127.0.0.1:3774");
  const [token, setToken] = useState("");
  const alive = useRef(true);
  const currentJob = useRef<string | undefined>(undefined);
  const submitting = useRef(false);
  const progress = useRef<HTMLDivElement>(null);
  // The poll effect must see the current translation without restarting the
  // loop on every render.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (currentJob.current)
        void invokeCommand("remote_ssh_cancel", {
          jobId: currentJob.current,
        }).catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (!jobId) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await invoke<SshSetup>("remote_ssh_poll", { jobId });
        if (disposed) return;
        setJob(next);
        if (next.done) {
          currentJob.current = undefined;
          submitting.current = false;
          setBusy(false);
          setJobId(undefined);
          setAnswer("");
          if (next.error) {
            // Cancelling is a user action, not a failure.
            if (next.error.trim().toLowerCase() === "connection cancelled")
              setNotice(tRef.current("conn.toast_cancelled"));
            else setError(next.error);
          } else if (next.machine) {
            const connectedMachine = next.machine;
            setAdding(false);
            setTarget("");
            setName("");
            setPort("");
            setNotice(
              updatingMachine
                ? tRef.current("conn.toast_updated", {
                    name: connectedMachine.name,
                  })
                : tRef.current("conn.toast_connected", {
                    name: connectedMachine.name,
                  }),
            );
            setUpdatingMachine(undefined);
            setStatus((current) => ({
              ...current,
              [connectedMachine.id]: "conn.status.connected",
            }));
            refreshRemoteMachines();
          }
          return;
        }
      } catch (reason) {
        if (disposed) return;
        setError(String(reason));
        void invokeCommand("remote_ssh_cancel", { jobId }).catch(() => {});
        currentJob.current = undefined;
        submitting.current = false;
        setBusy(false);
        setJobId(undefined);
        return;
      }
      timer = setTimeout(() => void poll(), 350);
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [jobId, updatingMachine]);
  const prompt = job?.prompt;
  const promptId = prompt?.id;
  useEffect(() => {
    setAnswer("");
    setAnswering(false);
    if (promptId)
      progress.current?.scrollIntoView?.({
        block: "nearest",
        behavior: "smooth",
      });
  }, [promptId]);
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      if (!busy)
        await Promise.all(
          machines.map(async (machine) => {
            let label: LocaleKey = "conn.status.connected";
            let update = false;
            try {
              const host = await remoteRequest<HostDescriptor>(
                machine.id,
                "environment.describe",
                { supportedProviders: REMOTE_PROVIDERS },
              );
              if (host.environmentId !== machine.environmentId) {
                // A different host answering is a security signal, not an
                // outage: it gets its own state and no update offer.
                label = "conn.status.identity_changed";
              } else {
                if (!host.providers.length) label = "conn.status.no_provider";
                update =
                  !host.capabilities?.includes("workspace.run") ||
                  !host.capabilities?.includes("git.worktreeCreate");
                if (update) label = "conn.status.update_needed";
              }
            } catch {
              label = "conn.status.offline";
            }
            if (!disposed)
              setNeedsUpdate((current) => ({
                ...current,
                [machine.id]: update,
              }));
            if (!disposed)
              setStatus((current) => ({ ...current, [machine.id]: label }));
          }),
        );
      if (!disposed) timer = setTimeout(() => void check(), 10_000);
    };
    void check();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [machines, busy]);
  const begin = async (machine?: RemoteMachine, upgrade = false) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setJob(undefined);
    setUpdatingMachine(upgrade ? machine?.id : undefined);
    try {
      const id = machine
        ? await invoke<string>("remote_ssh_reconnect", {
            machineId: machine.id,
            ...(upgrade ? { upgrade: true } : {}),
          })
        : await invoke<string>("remote_ssh_begin", {
            target: target.trim(),
            name: name.trim(),
            port: port ? Number(port) : null,
          });
      if (!alive.current) {
        await invoke("remote_ssh_cancel", { jobId: id });
        return;
      }
      currentJob.current = id;
      setJobId(id);
    } catch (reason) {
      submitting.current = false;
      if (alive.current) {
        setError(String(reason));
        setBusy(false);
      }
    }
  };
  const respond = async (value: string) => {
    if (!jobId || !job?.prompt || answering) return;
    setAnswering(true);
    setError("");
    try {
      await invoke("remote_ssh_answer", {
        jobId,
        promptId: job.prompt.id,
        answer: value,
      });
      setAnswer("");
    } catch (reason) {
      setError(String(reason));
      setAnswering(false);
    }
  };
  const remove = async (machine: RemoteMachine, revoke: boolean) => {
    setError("");
    setNotice("");
    setRevoking(true);
    try {
      if (revoke) {
        try {
          await remoteRequest(machine.id, "devices.revokeSelf");
        } catch (reason) {
          throw new Error(
            t("conn.err_revoke", {
              name: machine.name,
              reason: String(reason),
            }),
            { cause: reason },
          );
        }
      }
      await disconnectMachine(machine.id);
      setRemoving(undefined);
      setNotice(
        revoke
          ? t("conn.toast_revoked", { name: machine.name })
          : t("conn.toast_removed", { name: machine.name }),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (alive.current) setRevoking(false);
    }
  };
  return (
    <div id="setting-remote-machines" data-setting-id="remote-machines" className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold text-content">
            {t("settings.connections.machines.label")}
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-content/45">
            {t("conn.settings_desc")}
          </p>
        </div>
        {!adding && (
          <button
            className={`${button} flex shrink-0 items-center gap-2`}
            disabled={busy}
            onClick={() => {
              setAdding(true);
              setError("");
              setNotice("");
            }}
          >
            <Plus className="size-4" aria-hidden /> {t("conn.add_machine")}
          </button>
        )}
      </div>
      {machines.length > 0 ? (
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
                  <div
                    className="mt-1 text-[12px] text-content/50"
                    role="status"
                  >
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
                        className={button}
                        disabled={busy}
                        title={t("conn.update_host_title")}
                        onClick={() => void begin(machine, true)}
                      >
                        {t("conn.update_host")}
                      </button>
                    ) : null}
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => void begin(machine)}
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
                  onClick={() => {
                    setError("");
                    setRemoving(machine.id);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </div>
              {removing === machine.id && (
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
                      className={button}
                      disabled={revoking}
                      onClick={() => void remove(machine, true)}
                    >
                      {t("conn.revoke_remove")}
                    </button>
                    <button
                      className={button}
                      disabled={revoking}
                      onClick={() => void remove(machine, false)}
                    >
                      {t("conn.remove_desktop_only")}
                    </button>
                    <button
                      className="px-3 py-2 text-[13px] text-content/50"
                      disabled={revoking}
                      onClick={() => setRemoving(undefined)}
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
      ) : null}
      {adding && (
        <form
          className="flex flex-col gap-4 rounded-xl border border-stroke p-5"
          onSubmit={(event) => {
            event.preventDefault();
            void begin();
          }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-medium">{t("conn.ssh_title")}</h3>
            <span className="rounded bg-selection px-2 py-1 text-[11px] text-content/60">
              SSH
            </span>
          </div>
          <label className="flex flex-col gap-1.5 text-[12px] text-content/65">
            {t("conn.ssh_address")}
            <input
              autoFocus
              required
              disabled={busy}
              className={input}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder={t("conn.ssh_address_ph")}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] text-content/65">
            {t("conn.name_label")}{" "}
            <span className="sr-only">{t("conn.optional")}</span>
            <input
              disabled={busy}
              className={input}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("conn.name_ph")}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </label>
          <details className="text-[12px] text-content/50">
            <summary className="cursor-pointer">{t("conn.advanced")}</summary>
            <label className="mt-3 flex max-w-40 flex-col gap-1.5">
              {t("conn.ssh_port_label")}
              <input
                disabled={busy}
                type="number"
                min={1}
                max={65535}
                className={input}
                value={port}
                onChange={(event) => setPort(event.target.value)}
                placeholder={t("conn.port_ph")}
              />
            </label>
          </details>
          <p className="text-[12px] leading-relaxed text-content/45">
            {t("conn.ssh_desc1")}
          </p>
          <p className="text-[12px] leading-relaxed text-content/45">
            {t("conn.linux_desc_a")}
            <code className="rounded bg-content/10 px-1">
              loginctl enable-linger
            </code>
            {t("conn.linux_desc_b")}
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              className="px-3 py-2 text-[13px] text-content/50"
              onClick={() => setAdding(false)}
            >
              {t("settings.common.cancel")}
            </button>
            <button className={button} disabled={busy || !target.trim()}>
              {busy ? t("conn.connecting") : t("conn.connect")}
            </button>
          </div>
        </form>
      )}
      {busy && jobId && (
        <div
          className="flex flex-col gap-3 rounded-xl border border-stroke p-5"
          role="status"
          aria-busy="true"
          ref={progress}
        >
          <div className="flex items-center gap-2 text-[13px]">
            <Loader className="size-4 animate-spin" aria-hidden />
            {job?.message ?? t("conn.starting")}
          </div>
          {prompt && (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void respond(prompt.confirm ? "yes" : answer);
              }}
            >
              <p className="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-content/70">
                {prompt.message}
              </p>
              {!prompt.confirm && (
                <input
                  key={prompt.id}
                  autoFocus
                  type="password"
                  aria-label={t("conn.password_aria")}
                  autoComplete="current-password"
                  disabled={answering}
                  className={input}
                  value={answer}
                  onChange={(event) => setAnswer(event.target.value)}
                />
              )}
              <div className="flex gap-2">
                <button className={button} disabled={answering}>
                  {prompt.confirm
                    ? t("conn.trust_continue")
                    : t("conn.continue_")}
                </button>
                {prompt.confirm && (
                  <button
                    type="button"
                    className={button}
                    disabled={answering}
                    onClick={() => void respond("no")}
                  >
                    {t("conn.reject")}
                  </button>
                )}
              </div>
            </form>
          )}
          <button
            type="button"
            className="self-start text-[12px] text-content/50 hover:text-content"
            onClick={() => {
              if (jobId)
                void invokeCommand("remote_ssh_cancel", { jobId }).catch(
                  (reason) => setError(String(reason)),
                );
            }}
          >
            {t("conn.cancel_connection")}
          </button>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="whitespace-pre-wrap break-words rounded-lg bg-red-500/5 p-3 text-[12px] leading-relaxed text-red-400"
        >
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-[13px] text-emerald-500">
          {notice}
        </p>
      )}
      <details className="group/url overflow-hidden rounded-xl border border-stroke bg-content/2 open:bg-content/3">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 text-[12px] text-content/55 outline-none transition-colors hover:bg-selection-subtle hover:text-content focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-content/20 [&::-webkit-details-marker]:hidden">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-stroke bg-content/4 text-content/50">
            <Internet className="size-3.5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-content/75">
              {t("conn.by_url_title")}
            </span>
            <span className="mt-0.5 block text-[11px] text-content/40">
              {t("conn.by_url_desc")}
            </span>
          </span>
          <span className="hidden rounded-full border border-stroke px-2 py-0.5 text-[10px] font-medium text-content/35 sm:inline-flex">
            {t("conn.by_url_advanced")}
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-content/35 transition-transform duration-150 group-open/url:rotate-90"
            aria-hidden
          />
        </summary>
        <form
          className="grid gap-3 border-t border-stroke px-4 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            setError("");
            void connectMachine("", url, token)
              .then((machine) => {
                setToken("");
                setNotice(
                  t("conn.toast_connected_short", { name: machine.name }),
                );
              })
              .catch((reason) => setError(String(reason)))
              .finally(() => setBusy(false));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <label className="flex flex-col gap-1.5 text-[11px] text-content/55">
              {t("conn.host_url")}
              <input
                required
                disabled={busy}
                className={input}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-[11px] text-content/55">
              {t("conn.device_token")}
              <input
                required
                disabled={busy}
                type="password"
                autoComplete="off"
                aria-describedby="device-token-note"
                placeholder="••••••••"
                className={input}
                value={token}
                onChange={(event) => setToken(event.target.value)}
              />
            </label>
          </div>
          <p
            id="device-token-note"
            className="text-[11px] leading-relaxed text-content/40"
          >
            {t("conn.token_note")}
          </p>
          <button
            className={`${button} flex items-center gap-2 self-start`}
            disabled={busy}
          >
            {busy ? (
              <Loader className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            {t("conn.connect_by_url")}
          </button>
        </form>
      </details>
    </div>
  );
}
