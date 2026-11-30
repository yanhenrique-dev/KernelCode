import { Archive, EyeOff, Trash2 } from "../../shared/ui/icons";
import type { useLocale } from "../../shared/lib/locale";
import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { SessionFolder } from "../../features/sessions/model/sessionFolders";
import { formatReminderTime } from "../../features/sessions/model/sessionReminders";
import { sessionReminderPresets } from "../../features/sessions/ui/sessionReminderPresets";

type Options = {
  t: ReturnType<typeof useLocale>["t"];
  menuSessions: readonly SessionSummary[];
  menuSessionIds: readonly string[];
  multipleMenuSessions: boolean;
  allMenuSessionsPinned: boolean;
  allMenuSessionsArchived: boolean;
  menuReminderTimes: readonly number[];
  canRemoveMenuSessionsFromFolders: boolean;
  sessionFolders: readonly SessionFolder[];
  canCancelReminders: boolean;
  canPin: boolean;
  canRename: boolean;
  canLinkWorkItem: boolean;
  canSetReminders: boolean;
  canArchive: boolean;
  canDelete: boolean;
};

/** The session context menu, in the order the actions are offered. */
export function buildSessionMenuItems({
  t,
  menuSessions,
  menuSessionIds,
  multipleMenuSessions,
  allMenuSessionsPinned,
  allMenuSessionsArchived,
  menuReminderTimes,
  canRemoveMenuSessionsFromFolders,
  sessionFolders,
  canCancelReminders,
  canPin,
  canRename,
  canLinkWorkItem,
  canSetReminders,
  canArchive,
  canDelete,
}: Options): ExplorerMenuItem[] {
  return [
    ...(canCancelReminders && menuReminderTimes.length > 0
      ? [
          {
            kind: "item" as const,
            id: "reminder:cancel",
            label: t("shell.sidebar.reminder_cancel"),
            description:
              menuReminderTimes.length === 1
                ? formatReminderTime(menuReminderTimes[0])
                : t("shell.sidebar.reminder_cancel_multiple"),
          },
          { kind: "sep" as const },
        ]
      : []),
    ...(canPin
      ? [
          {
            kind: "item" as const,
            id: "pin",
            label: allMenuSessionsPinned
              ? t("shell.sidebar.unpin")
              : t("shell.sidebar.pin"),
          },
        ]
      : []),
    ...(!multipleMenuSessions && canRename
      ? [
          {
            kind: "item" as const,
            id: "rename",
            label: t("shell.sidebar.rename"),
            shortcut: "F2",
          },
        ]
      : []),
    ...(!multipleMenuSessions
      ? [
          {
            kind: "item" as const,
            id: "copy-session-id",
            label: t("shell.sidebar.copy_session_id"),
            submenu: [
              {
                kind: "item" as const,
                id: "copy-harness-session-id",
                label: t("shell.sidebar.harness_session_id"),
                disabled: !menuSessions[0]?.providerSessionId,
              },
              {
                kind: "item" as const,
                id: "copy-kernelcode-session-id",
                label: t("shell.sidebar.kernelcode_session_id"),
              },
            ],
          },
        ]
      : []),
    ...(!multipleMenuSessions && canLinkWorkItem
      ? [
          {
            kind: "item" as const,
            id: "link-work-item",
            label: menuSessions[0]?.linkedWorkItem
              ? t("shell.sidebar.edit_github_link")
              : t("shell.sidebar.link_github"),
          },
        ]
      : []),
    {
      kind: "item",
      id: "reminder",
      label: t("shell.sidebar.remind"),
      disabled: !canSetReminders,
      submenu: sessionReminderPresets(undefined, t),
    },
    { kind: "sep" as const },
    {
      kind: "item" as const,
      id: "folder-new",
      label: t("shell.sidebar.new_folder"),
    },
    ...(sessionFolders.length > 0 ? [{ kind: "sep" as const }] : []),
    ...sessionFolders.map((folder) => ({
      kind: "item" as const,
      id: `folder-add:${folder.id}`,
      label: t("shell.sidebar.add_to", { folder: folder.name }),
      checked:
        menuSessionIds.length > 0 &&
        menuSessionIds.every((sessionId) =>
          folder.sessionIds.includes(sessionId),
        ),
    })),
    ...(canRemoveMenuSessionsFromFolders
      ? [
          {
            kind: "item" as const,
            id: "folder-remove",
            label: multipleMenuSessions
              ? t("shell.sidebar.remove_from_folders")
              : t("shell.sidebar.remove_from_folder"),
          },
        ]
      : []),
    ...(canArchive || canDelete
      ? [
          { kind: "sep" as const },
          ...(canArchive
            ? [
                {
                  kind: "item" as const,
                  id: "archive",
                  label: allMenuSessionsArchived
                    ? t("shell.project.unarchive")
                    : t("shell.sidebar.hide_session"),
                  icon: allMenuSessionsArchived ? Archive : EyeOff,
                },
              ]
            : []),
          ...(canDelete
            ? [
                {
                  kind: "item" as const,
                  id: "delete",
                  label: t("shell.sidebar.delete_session"),
                  shortcut: "⌫",
                  danger: true,
                  pill: true,
                  icon: Trash2,
                },
              ]
            : []),
        ]
      : []),
  ];
}
