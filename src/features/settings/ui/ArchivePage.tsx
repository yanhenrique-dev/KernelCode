import { getIntlLocale, useLocale } from "../../../shared/lib/locale";
import { useEffect, useMemo, useState } from "react";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { RemoveProjectDialog } from "../../projects/ui/RemoveProjectDialog";
import {
  Modal,
  ModalBody,
  ModalFooter,
  modalButtonDanger,
  modalButtonGhost,
} from "../../../shared/ui/Modal";
import { prettyCwd, projectKey, projectName } from "../../../shared/lib/paths";
import {
  loadArchivedProjects,
  looksLikeProject,
  subscribeArchivedProjects,
  type ArchivedProject,
} from "../../projects/model/recents";
import { sessionDisplayTitle } from "../../sessions/model/session";
import {
  loadSessionSidebarFilters,
  saveSessionSidebarFilters,
} from "../../sessions/model/sessionFilters";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import {
  loadTabGroupLabels,
  resolveTabGroupLabel,
} from "../../workspace/model/tabGroups";
import { Group, Row, Toggle } from "./controls";

function useArchivedProjects(): ArchivedProject[] {
  const [items, setItems] = useState(loadArchivedProjects);
  useEffect(
    () => subscribeArchivedProjects(() => setItems(loadArchivedProjects())),
    [],
  );
  return items;
}

function archivedProjectLabel(path: string): string {
  return resolveTabGroupLabel(
    projectKey(path),
    loadTabGroupLabels(),
    projectName(path),
  );
}

export function ArchivePage({
  cwd,
  sessions,
  onOpenSession,
  onArchiveSession,
  onDeleteSession,
  onRestoreProject,
  onDeleteProject,
}: {
  cwd: string;
  sessions: SessionSummary[];
  onOpenSession: (sessionId: string) => void;
  onArchiveSession: (sessionId: string, archived: boolean) => void;
  onDeleteSession: (sessionId: string) => void;
  onRestoreProject?: (path: string) => void;
  onDeleteProject?: (path: string) => void;
}) {
  const { t } = useLocale();
  const [filters, setFilters] = useState(loadSessionSidebarFilters);
  const [deleting, setDeleting] = useState<ArchivedProject | null>(null);
  const [deletingSession, setDeletingSession] = useState<string | null>(null);
  const archivedProjects = useArchivedProjects();
  const archived = useMemo(
    () =>
      sessions
        .filter((session) => session.archived)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [sessions],
  );

  const onShowArchived = (showArchived: boolean) => {
    const next = { ...filters, showArchived };
    saveSessionSidebarFilters(next);
    setFilters(next);
  };

  return (
    <>
      <Group
        title={t("settings.archive.projects.title")}
        description={t("settings.archive.projects.description")}
      >
        {archivedProjects.length === 0 ? (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            {t("settings.archive.projects.empty")}
          </p>
        ) : (
          archivedProjects.map((project) => (
            <div
              key={project.path}
              className="flex items-center gap-3 border-b border-content/5 px-4 py-2.5 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px]">
                  {archivedProjectLabel(project.path)}
                </div>
                <div className="truncate text-[11px] text-content/40">
                  {prettyCwd(project.path)}
                </div>
              </div>
              {onRestoreProject ? (
                <SecondaryButton onClick={() => onRestoreProject(project.path)}>
                  {t("settings.archive.projects.restore")}
                </SecondaryButton>
              ) : null}
              {onDeleteProject ? (
                <SecondaryButton danger onClick={() => setDeleting(project)}>
                  {t("git.confirm.delete_short")}
                </SecondaryButton>
              ) : null}
            </div>
          ))
        )}
      </Group>

      <Group
        title={
          looksLikeProject(cwd)
            ? t("settings.archive.sessions.title_in_project", {
                projectName: projectName(cwd),
              })
            : t("settings.archive.sessions.title")
        }
      >
        <Row
          id="show-archived"
          label={t("settings.archive.show_archived.label")}
          description={t("settings.archive.show_archived.description")}
        >
          <Toggle
            label={t("settings.archive.show_archived.label")}
            on={filters.showArchived}
            onChange={onShowArchived}
          />
        </Row>
        {!looksLikeProject(cwd) ? (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            {t("settings.archive.sessions.empty_no_project")}
          </p>
        ) : archived.length === 0 ? (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            {t("settings.archive.sessions.empty")}
          </p>
        ) : (
          archived.map((session) => (
            <div
              key={session.id}
              className="flex items-center gap-3 border-b border-content/5 px-4 py-2.5 last:border-b-0"
            >
              <HarnessIcon
                harness={session.harness}
                className="size-3.5 shrink-0"
              />
              <button
                type="button"
                onClick={() => onOpenSession(session.id)}
                className="min-w-0 flex-1 truncate text-left text-[13px] hover:text-content"
              >
                {sessionDisplayTitle(session.title, session.harness, t)}
              </button>
              <span className="shrink-0 text-[11px] text-content/35 tabular-nums">
                {formatDate(session.updatedAt)}
              </span>
              <SecondaryButton
                onClick={() => onArchiveSession(session.id, false)}
              >
                {t("settings.archive.sessions.unarchive")}
              </SecondaryButton>
              <SecondaryButton
                danger
                onClick={() => setDeletingSession(session.id)}
              >
                {t("git.confirm.delete_short")}
              </SecondaryButton>
            </div>
          ))
        )}
      </Group>

      {deleting ? (
        <RemoveProjectDialog
          name={archivedProjectLabel(deleting.path)}
          path={deleting.path}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            onDeleteProject?.(deleting.path);
            setDeleting(null);
          }}
        />
      ) : null}
      {deletingSession ? (
        <Modal
          title={t("settings.archive.session_delete.title")}
          size="sm"
          onClose={() => setDeletingSession(null)}
        >
          <ModalBody>
            <p className="text-[13px] leading-[1.55] text-content/70">
              {t("settings.archive.session_delete.body")}
            </p>
          </ModalBody>
          <ModalFooter>
            <button
              type="button"
              onClick={() => setDeletingSession(null)}
              className={modalButtonGhost}
            >
              {t("settings.common.cancel")}
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteSession(deletingSession);
                setDeletingSession(null);
              }}
              className={modalButtonDanger}
            >
              {t("settings.archive.dialog.confirm")}
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
    </>
  );
}

// One formatter per locale, shared by every archived session row.
const archivedDateFormats = new Map<string, Intl.DateTimeFormat>();

function formatDate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  try {
    const locale = getIntlLocale();
    let format = archivedDateFormats.get(locale);
    if (!format) {
      format = new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
      });
      archivedDateFormats.set(locale, format);
    }
    return format.format(new Date(value));
  } catch {
    return "";
  }
}

/** Monos on or off, and each Mono the user has. */
