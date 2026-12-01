import { invokeCommand } from "../../../platform/tauri/commands";
import { invoke } from "../../../platform/tauri/invoke";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { useEffect, useRef, useState } from "react";
import { Plus } from "../../../shared/ui/icons";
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
import { MachineList } from "./MachineList";
import { RemoteUrlConnect } from "./RemoteUrlConnect";
import { SshSetupForm } from "./SshSetupForm";
import { SshSetupProgress } from "./SshSetupProgress";
import { CONNECTIONS_BUTTON } from "./connectionsSettingsStyles";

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
  const connectByUrl = () => {
    if (busy) return;
    setBusy(true);
    setError("");
    void connectMachine("", url, token)
      .then((machine) => {
        setToken("");
        setNotice(t("conn.toast_connected_short", { name: machine.name }));
      })
      .catch((reason) => setError(String(reason)))
      .finally(() => setBusy(false));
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
            className={`${CONNECTIONS_BUTTON} flex shrink-0 items-center gap-2`}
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
      <MachineList
        machines={machines}
        loaded={loaded}
        machinesError={machinesError}
        adding={adding}
        status={status}
        needsUpdate={needsUpdate}
        busy={busy}
        removingId={removing}
        revoking={revoking}
        onReconnect={begin}
        onRemoveRequest={(machineId) => {
          setError("");
          setRemoving(machineId);
        }}
        onCancelRemove={() => setRemoving(undefined)}
        onRemove={remove}
      />
      {adding && (
        <SshSetupForm
          busy={busy}
          target={target}
          name={name}
          port={port}
          onTargetChange={setTarget}
          onNameChange={setName}
          onPortChange={setPort}
          onCancel={() => setAdding(false)}
          onSubmit={() => void begin()}
        />
      )}
      {busy && jobId && (
        <SshSetupProgress
          job={job}
          answer={answer}
          answering={answering}
          progressRef={progress}
          onAnswerChange={setAnswer}
          onRespond={(value) => void respond(value)}
          onCancel={() => {
            if (jobId)
              void invokeCommand("remote_ssh_cancel", { jobId }).catch(
                (reason) => setError(String(reason)),
              );
          }}
        />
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
      <RemoteUrlConnect
        url={url}
        token={token}
        busy={busy}
        onUrlChange={setUrl}
        onTokenChange={setToken}
        onConnect={connectByUrl}
      />
    </div>
  );
}
