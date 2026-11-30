import { useMemo, memo } from "react";

import { confirmAction, showError } from "../../shared/lib/dialogs";
import { useLocale } from "../../shared/lib/locale";
import { isRemoteProjectPath } from "../../features/projects/model/recents";
import type { LinkedWorkItem } from "../../features/sessions/model/session";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import {
  refreshRemoteProjectSessions,
  remoteRequest,
  remotePendingWorktree,
  remoteSessionFor,
  useRemoteProjectSessions,
} from "../../features/connections/model/connections";
import {
  parseRemotePath,
  remotePath,
  remoteProjectFor,
} from "../../features/connections/model/remoteProjects";
import {
  remoteSessionSignals,
  remoteSessionSummary,
} from "./remoteSidebarSessions";
import type { SidebarProps } from "./SidebarProps";
import { useSidebarController } from "./useSidebarController";
import { SidebarAside } from "./SidebarAside";
import { SidebarRoot, SidebarRuntimeProvider } from "./SidebarRoot";

function SidebarComponent({
  cwd,
  gitCwd,
  sessions,
  busySessionIds,
  approvalSessionIds,
  activeSessionId,
  onSelectRemoteSession,
  onRemoteSessionDeleted,
  onSelectSession: onSelectLocalSession,
  onPrefetchSession: onPrefetchLocalSession,
  onPlaceSessionOnPane: onPlaceLocalSessionOnPane,
  onRenameSession: onRenameLocalSession,
  onArchiveSession: onArchiveLocalSession,
  onArchiveSessions: onArchiveLocalSessions,
  onPinSession: onPinLocalSession,
  onPinSessions: onPinLocalSessions,
  onSetSessionLinkedWorkItem: onSetLocalSessionLinkedWorkItem,
  onDeleteSession: onDeleteLocalSession,
  onDeleteSessions: onDeleteLocalSessions,
  ...props
}: SidebarProps) {
  const { t } = useLocale();
  const remoteProject = isRemoteProjectPath(cwd);
  const remote = useRemoteProjectSessions(cwd, remoteProject);
  const hostProject = remoteProject ? remoteProjectFor(cwd) : undefined;
  const remoteChange = async (
    sessionId: string,
    patch: {
      title?: string;
      archived?: boolean;
      pinned?: boolean;
      linkedWorkItem?: LinkedWorkItem | null;
    },
  ) => {
    if (!remote.machine || !hostProject) {
      void showError(t("shell.sidebar.remote_change_requires_machine"));
      return;
    }
    try {
      await remoteRequest(remote.machine.id, "sessions.update", {
        projectId: hostProject.projectId,
        sessionId,
        ...patch,
      });
      refreshRemoteProjectSessions();
    } catch (error) {
      void showError(`${t("shell.sidebar.update_failed")}\n\n${String(error)}`);
    }
  };
  const remoteDelete = async (sessionIds: readonly string[]) => {
    if (sessionIds.length === 0) return;
    if (!remote.machine || !hostProject) {
      void showError(t("shell.sidebar.remote_delete_requires_machine"));
      return;
    }
    if (
      !(await confirmAction(
        t("shell.sidebar.delete_confirm", {
          conversations:
            sessionIds.length === 1
              ? t("shell.sidebar.delete_confirm_this")
              : t("shell.sidebar.delete_confirm_many", {
                  count: sessionIds.length,
                }),
        }),
      ))
    )
      return;
    try {
      for (const sessionId of sessionIds) {
        await remoteRequest(remote.machine.id, "sessions.delete", {
          projectId: hostProject.projectId,
          sessionId,
        });
        onRemoteSessionDeleted?.(sessionId);
      }
      refreshRemoteProjectSessions();
    } catch (error) {
      void showError(`${t("shell.sidebar.delete_failed")}\n\n${String(error)}`);
      refreshRemoteProjectSessions();
    }
  };
  const onSelectSession = remoteProject
    ? (sessionId: string) => onSelectRemoteSession?.(cwd, sessionId)
    : onSelectLocalSession;
  const onPrefetchSession = remoteProject ? undefined : onPrefetchLocalSession;
  const onPlaceSessionOnPane = remoteProject
    ? undefined
    : onPlaceLocalSessionOnPane;
  const onRenameSession = remoteProject
    ? (sessionId: string, title: string) => {
        void remoteChange(sessionId, { title });
      }
    : onRenameLocalSession;
  const onArchiveSession = remoteProject
    ? (sessionId: string, archived: boolean) => {
        void remoteChange(sessionId, { archived });
      }
    : onArchiveLocalSession;
  const onArchiveSessions = remoteProject
    ? (sessionIds: readonly string[], archived: boolean) => {
        void Promise.all(
          sessionIds.map((id) => remoteChange(id, { archived })),
        );
      }
    : onArchiveLocalSessions;
  const onPinSession = remoteProject
    ? (sessionId: string, pinned: boolean) => {
        void remoteChange(sessionId, { pinned });
      }
    : onPinLocalSession;
  const onPinSessions = remoteProject
    ? (sessionIds: readonly string[], pinned: boolean) => {
        void Promise.all(sessionIds.map((id) => remoteChange(id, { pinned })));
      }
    : onPinLocalSessions;
  const onDeleteSession = remoteProject
    ? (sessionId: string) => {
        void remoteDelete([sessionId]);
      }
    : onDeleteLocalSession;
  const onDeleteSessions = remoteProject
    ? (sessionIds: readonly string[]) => {
        void remoteDelete(sessionIds);
      }
    : onDeleteLocalSessions;
  const onSetSessionLinkedWorkItem = remoteProject
    ? (sessionId: string, item: LinkedWorkItem | undefined) => {
        void remoteChange(sessionId, { linkedWorkItem: item ?? null });
      }
    : onSetLocalSessionLinkedWorkItem;
  const activeRemoteId = activeSessionId
    ? remoteSessionFor(activeSessionId)
    : undefined;
  const activeListedSessionId = remoteProject
    ? activeRemoteId
    : activeSessionId;
  const remoteSignals = useMemo(
    () => (remoteProject ? remoteSessionSignals(remote.sessions) : undefined),
    [remoteProject, remote.sessions],
  );
  const listedBusySessionIds = remoteSignals?.busySessionIds ?? busySessionIds;
  const listedApprovalSessionIds =
    remoteSignals?.approvalSessionIds ?? approvalSessionIds;
  const projectSessions: SessionSummary[] = useMemo(
    () =>
      remoteProject
        ? remote.sessions.map((session) => remoteSessionSummary(session, cwd))
        : sessions,
    [remoteProject, remote.sessions, sessions, cwd],
  );
  const remoteExecutionCwd =
    remote.sessions.find((session) => session.id === activeRemoteId)?.cwd ??
    (activeSessionId ? remotePendingWorktree(activeSessionId) : undefined) ??
    (remoteProject && gitCwd && gitCwd !== cwd
      ? (parseRemotePath(gitCwd)?.hostPath ?? gitCwd)
      : undefined) ??
    undefined;
  const gitRoot =
    remoteProject && hostProject
      ? remotePath(
          hostProject.environmentId,
          remoteExecutionCwd ?? hostProject.cwd,
        )
      : gitCwd || cwd;

  const runtime = useSidebarController(
    {
      ...props,
      cwd,
      gitCwd,
      sessions,
      busySessionIds,
      approvalSessionIds,
      activeSessionId,
      onSelectSession: onSelectLocalSession,
    },
    {
      remoteProject,
      machineConnected: !!remote.machine,
      remoteLoaded: remote.loaded,
      projectSessions,
      busySessionIds: listedBusySessionIds,
      approvalSessionIds: listedApprovalSessionIds,
      activeListedSessionId,
      gitRoot,
      onSelectSession,
      onPrefetchSession,
      onPlaceSessionOnPane,
      onRenameSession,
      onArchiveSession,
      onArchiveSessions,
      onPinSession,
      onPinSessions,
      onSetSessionLinkedWorkItem,
      onDeleteSession,
      onDeleteSessions,
    },
  );

  return (
    <SidebarRuntimeProvider value={runtime}>
      <SidebarRoot sidebarContent={<SidebarAside />} />
    </SidebarRuntimeProvider>
  );
}

export const Sidebar = memo(SidebarComponent);
