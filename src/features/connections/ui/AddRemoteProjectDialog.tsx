import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { LAYER } from "../../../shared/lib/layers";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonGhost,
  modalButtonPrimary,
} from "../../../shared/ui/Modal";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { ChevronRight, Folder } from "../../../shared/ui/icons";
import {
  OPEN_CONNECTIONS_EVENT,
  remoteRequest,
  useRemoteMachines,
} from "../model/connections";
import { rememberRemoteProject } from "../model/remoteProjects";
import type { HostDirectory, HostProject } from "../model/protocol";

/** Adds a project whose folder is on a connected machine. Sessions in it run
 * on that machine; the project otherwise behaves like any other in the rail. */
export function AddRemoteProjectDialog({
  onCancel,
  onOpen,
}: {
  onCancel: () => void;
  /** Receives the new project's rail key. */
  onOpen: (key: string) => void;
}) {
  const { t } = useLocale();
  const { machines, loaded } = useRemoteMachines();
  const [machineId, setMachineId] = useState<string>();
  const machine =
    machines.find((entry) => entry.id === machineId) ?? machines[0];
  const activeMachineId = machine?.id;
  const [path, setPath] = useState("");
  const [directory, setDirectory] = useState<HostDirectory>();
  const [loading, setLoading] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const requestVersion = useRef(0);
  const cancel = () => {
    alive.current = false;
    requestVersion.current++;
    onCancel();
  };
  // Set on every mount: development StrictMode mounts, unmounts and mounts
  // again, and responses after the first cleanup must still be shown.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const browse = useCallback(
    async (next?: string) => {
      if (!activeMachineId) return;
      const version = ++requestVersion.current;
      setLoading(true);
      setOpening(false);
      setError("");
      try {
        const value = await remoteRequest<HostDirectory>(
          activeMachineId,
          "projects.browse",
          { path: next },
        );
        if (!alive.current || version !== requestVersion.current) return;
        setDirectory(value);
        setPath(value.path);
      } catch (reason) {
        if (alive.current && version === requestVersion.current)
          setError(String(reason).replace(/^Error: /, ""));
      } finally {
        if (alive.current && version === requestVersion.current)
          setLoading(false);
      }
    },
    [activeMachineId],
  );

  const parent = directory?.parent;
  useEffect(() => {
    setDirectory(undefined);
    setPath("");
    if (activeMachineId) void browse();
  }, [activeMachineId, browse]);

  const open = async () => {
    if (!machine || !path.trim() || opening) return;
    const version = ++requestVersion.current;
    setOpening(true);
    setLoading(false);
    setError("");
    try {
      const project = await remoteRequest<HostProject>(
        machine.id,
        "projects.open",
        { cwd: path.trim() },
      );
      if (alive.current && version === requestVersion.current)
        onOpen(rememberRemoteProject(machine.environmentId, project).key);
    } catch (reason) {
      if (alive.current && version === requestVersion.current) setError(String(reason).replace(/^Error: /, ""));
    } finally {
      if (alive.current && version === requestVersion.current) setOpening(false);
    }
  };

  return (
    <Modal
      title={t("conn.open_folder_title")}
      size="sm"
      onClose={() => {
        if (!opening) cancel();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void open();
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <ModalBody className="gap-3">
          <p className="text-[12px] leading-snug text-content/55">
            {t("conn.open_folder_desc")}
          </p>
          {!loaded ? null : !machine ? (
            <p className="text-[12px] leading-snug text-content/55">
              {t("conn.no_machines")}
            </p>
          ) : (
            <>
              {machines.length > 1 ? (
                <SearchableSelect
                  label={t("conn.machine")}
                  value={machine.id}
                  options={machines.map((entry) => ({
                    value: entry.id,
                    label: entry.name,
                    keywords: entry.ssh?.target ?? entry.endpoint,
                  }))}
                  onChange={setMachineId}
                  searchable={false}
                  layer={LAYER.dialogPopover}
                />
              ) : (
                <p className="text-[12px] text-content/55">
                  {t("conn.on_machine")}{" "}
                  <span className="text-content/80">{machine.name}</span>
                </p>
              )}
              <input
                aria-label={t("conn.folder_path")}
                className="h-9 shrink-0 rounded-md border border-content/10 bg-background-base px-2.5 font-mono text-[12px] text-content outline-none placeholder:text-content/35 focus:border-content/25"
                placeholder="/home/me/code/my-app"
                value={path}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                autoComplete="off"
                onChange={(event) => setPath(event.target.value)}
              />
              <div
                role="group"
                aria-label={t("conn.folders")}
                className="max-h-56 min-h-28 overflow-y-auto overscroll-contain rounded-md border border-content/10"
              >
                <div className="p-1">
                  {parent ? (
                    <FolderRow name=".." onOpen={() => void browse(parent)} />
                  ) : null}
                  {directory?.entries.map((entry) => (
                    <FolderRow
                      key={entry.path}
                      name={entry.name}
                      onOpen={() => void browse(entry.path)}
                    />
                  ))}
                  {directory && !directory.entries.length ? (
                    <p className="px-2 py-1.5 text-[12px] text-content/45">
                      {t("conn.no_subfolders")}
                    </p>
                  ) : null}
                  {!directory && loading ? (
                    <p className="px-2 py-1.5 text-[12px] text-content/45">
                      {t("conn.loading_folders")}
                    </p>
                  ) : null}
                </div>
              </div>
              {error ? <ModalError>{error}</ModalError> : null}
            </>
          )}
        </ModalBody>
        <ModalFooter>
          {!loaded || machine ? (
            <button
              type="button"
              onClick={cancel}
              className={modalButtonGhost}
            >
              {t("settings.common.cancel")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                cancel();
                window.dispatchEvent(new Event(OPEN_CONNECTIONS_EVENT));
              }}
              className={modalButtonPrimary}
            >
              {t("conn.add_machine")}
            </button>
          )}
          {loaded && machine ? (
            <button
              type="submit"
              disabled={opening || !path.trim()}
              className={modalButtonPrimary}
            >
              {opening ? t("conn.opening") : t("conn.open")}
            </button>
          ) : null}
        </ModalFooter>
      </form>
    </Modal>
  );
}

function FolderRow({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-content/75 hover:bg-content/8 hover:text-content"
    >
      <Folder
        className="size-3.5 shrink-0 text-content/45"
        strokeWidth={1.75}
        aria-hidden />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <ChevronRight className="size-3 shrink-0 text-content/30" aria-hidden />
    </button>
  );
}
