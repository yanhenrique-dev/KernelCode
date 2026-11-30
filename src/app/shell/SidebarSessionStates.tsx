import type { ReactNode } from "react";

import { Plus } from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { SessionsEmpty } from "../../features/sessions/ui/SessionsEmpty";

type NoProjectProps = {
  inset: boolean;
  onOpenProject?: () => void;
};

/** Shown in place of the list when no project is selected. */
export function SidebarNoProject({ inset, onOpenProject }: NoProjectProps) {
  const { t } = useLocale();
  return (
    <div className="px-3 py-2 text-[12px] text-content/50">
      <p>{t("shell.sidebar.no_project_folder")}</p>
      {inset && onOpenProject ? (
        <button
          type="button"
          onClick={onOpenProject}
          className="mt-2 flex items-center gap-1.5 rounded-md bg-content/5 px-2 py-1.5 text-content/70 hover:bg-content/10 hover:text-content"
        >
          <Plus className="size-3.5" strokeWidth={1.75} />
          {t("shell.project.open_project")}
        </button>
      ) : null}
    </div>
  );
}

type PlaceholderProps = {
  pendingFirstLoad: boolean;
  failed: boolean;
  empty: boolean;
  inset: boolean;
  sessionsLabel: ReactNode;
  narrowedByUser: boolean;
  searchNarrowed: boolean;
  remoteProject: boolean;
  machineConnected: boolean;
};

/**
 * The list's non-row states. A project's first load stays blank on purpose:
 * the listing resolves within a frame or two, and a placeholder only flashed.
 * This is checked before the empty state so it cannot claim "No sessions yet"
 * before the rows have landed.
 */
export function SidebarSessionsPlaceholder({
  pendingFirstLoad,
  failed,
  empty,
  inset,
  sessionsLabel,
  narrowedByUser,
  searchNarrowed,
  remoteProject,
  machineConnected,
}: PlaceholderProps) {
  const { t } = useLocale();
  if (pendingFirstLoad) return null;
  if (failed) {
    return (
      <p className="px-3 py-2 text-[12px] text-content/50">
        {t("shell.sidebar.load_sessions_error")}
      </p>
    );
  }
  if (!empty) return null;
  // A narrowed-down result is a transient answer to what the user just typed,
  // so it stays a quiet line of text. Only the genuine "this project has
  // nothing in it" case earns the illustration.
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col${inset ? " px-2 pt-1" : ""}`}
    >
      {sessionsLabel}
      {narrowedByUser ? (
        <p
          className={`${inset ? "px-2" : "px-3"} py-2 text-[12px] text-content/50`}
        >
          {searchNarrowed
            ? t("shell.sidebar.no_matching_sessions")
            : t("shell.sidebar.no_sessions_match_filters")}
        </p>
      ) : remoteProject && !machineConnected ? (
        <p
          className={`${inset ? "px-2" : "px-3"} py-2 text-[12px] text-content/45`}
        >
          {t("shell.sidebar.machine_disconnected")}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <SessionsEmpty message={t("shell.sidebar.sessions_start_hint")} />
        </div>
      )}
    </div>
  );
}
