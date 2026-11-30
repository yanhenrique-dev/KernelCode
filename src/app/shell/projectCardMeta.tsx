import type { Translate } from "../../shared/lib/locale";
import { useLocale } from "../../shared/lib/locale";
import { formatInteger } from "../../shared/lib/numbers";
import type { GitDiffStats } from "../../platform/tauri/fs";
import {
  OPEN_REMOTE_PROJECT_EVENT,
  useRemoteMachineOnline,
  useRemoteMachines,
} from "../../features/connections/model/connections";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";

/** Opens the add-remote-project dialog through the app-level listener. */
export function openRemoteProject() {
  window.dispatchEvent(new Event(OPEN_REMOTE_PROJECT_EVENT));
}

/** A row's remote machine and live connection, resolved for its badge. */
export function useProjectRemote(path: string, t: Translate) {
  const remote = remoteProjectFor(path);
  const { machines } = useRemoteMachines(!!remote);
  const machine = remote
    ? machines.find((entry) => entry.environmentId === remote.environmentId)
    : undefined;
  const online = useRemoteMachineOnline(machine?.id);
  const connection = !remote
    ? ""
    : !machine
      ? t("shell.project.machine_offline")
      : online === undefined
        ? t("shell.project.connecting")
        : online
          ? t("conn.status.connected")
          : t("shell.project.reconnecting");
  return { remote, machine, online, connection };
}

/** The uncommitted-change counts shown at the end of a project row. */
export function ProjectDiffStat({
  additions,
  deletions,
}: {
  additions: number;
  deletions: number;
}) {
  const { t } = useLocale();
  if (additions <= 0 && deletions <= 0) return null;

  const label = [
    additions > 0 ? `+${formatInteger(additions)}` : "",
    deletions > 0 ? `-${formatInteger(deletions)}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span
      title={`${label} ${t("shell.project.uncommitted")}`}
      className="flex shrink-0 items-center gap-1 font-sans text-[11px] font-semibold tabular-nums"
    >
      {additions > 0 ? (
        <span className="text-diff-add-fg">+{formatInteger(additions)}</span>
      ) : null}
      {deletions > 0 ? (
        <span className="text-diff-del-fg">-{formatInteger(deletions)}</span>
      ) : null}
    </span>
  );
}

export function projectCardTitle(
  t: Translate,
  path: string,
  name: string,
  stats: GitDiffStats | null,
  busy: boolean,
): string {
  const parts = [name, path];
  if (busy) parts.push(t("shell.project.working"));
  const files = stats?.files ?? 0;
  const additions = stats?.additions ?? 0;
  const deletions = stats?.deletions ?? 0;
  if (files > 0 || additions > 0 || deletions > 0) {
    parts.push(
      [
        files > 0
          ? files === 1
            ? t("shell.project.files_changed_one", { count: files })
            : t("shell.project.files_changed_many", { count: files })
          : "",
        additions > 0 ? `+${formatInteger(additions)}` : "",
        deletions > 0 ? `-${formatInteger(deletions)}` : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
  return parts.join("\n");
}

export function projectCardAriaLabel(
  t: Translate,
  name: string,
  stats: GitDiffStats | null,
  busy: boolean,
): string {
  const parts = [name];
  if (busy) parts.push(t("shell.project.working").toLowerCase());
  const files = stats?.files ?? 0;
  const additions = stats?.additions ?? 0;
  const deletions = stats?.deletions ?? 0;
  if (files > 0) {
    parts.push(
      files === 1
        ? t("shell.project.files_changed_one", { count: files })
        : t("shell.project.files_changed_many", { count: files }),
    );
  }
  if (additions > 0) parts.push(`+${formatInteger(additions)}`);
  if (deletions > 0) parts.push(`-${formatInteger(deletions)}`);
  return parts.join(", ");
}
