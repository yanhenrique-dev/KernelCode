import {
  AppWindow,
  Archive,
  BellOff,
  FolderOpen,
  FolderTree,
  ImagePlus,
  Pin,
  PinOff,
  Settings,
  Trash2,
} from "../../shared/ui/icons";
import type { ExternalEditor } from "../../platform/tauri/fs";
import type { ProjectGroup } from "../../features/projects/model/projectGroups";
import type { TabGroupMenuExtraItem } from "../../features/workspace/ui/TabGroupMenu";
import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import { notificationMuteActions } from "../../features/notifications/ui/notificationMuteActions";
import { t, loadLocale } from "../../shared/lib/locale";

export const trNow = (
  key: Parameters<typeof t>[1],
  vars?: Record<string, string | number>,
) => t(loadLocale(), key, vars);

/** One reveal label for every platform, like the rest of the fork's menus. */
const revealLabel = () => trNow("shell.project.open_containing_folder");

function projectGroupSubmenu(
  projectGroups: ProjectGroup[],
  currentProjectGroupId: string | undefined,
): ExplorerMenuItem[] {
  return [
    {
      kind: "item",
      id: "project-group:new",
      label: trNow("shell.project.new_group"),
    },
    ...(projectGroups.length > 0 ? [{ kind: "sep" } as const] : []),
    ...projectGroups.map((group) => ({
      kind: "item" as const,
      id: `project-group:${group.id}`,
      label: group.name,
      checked: group.id === currentProjectGroupId,
    })),
    ...(projectGroups.length > 0 ? [{ kind: "sep" } as const] : []),
    {
      kind: "item",
      id: "project-group:none",
      label: trNow("shell.project.ungrouped"),
      checked: currentProjectGroupId == null,
    },
  ];
}

type ExtraItemsOptions = {
  pinned: boolean;
  canRemove: boolean;
  canConfigureNotifications: boolean;
  notificationReady: boolean;
  externalEditors: ExternalEditor[] | null;
  projectGroups: ProjectGroup[];
  currentProjectGroupId: string | undefined;
  railOptions: boolean;
};

/** The project menu rows after the shared appearance controls. */
export function projectMenuExtraItems({
  pinned,
  canRemove,
  canConfigureNotifications,
  notificationReady,
  externalEditors,
  projectGroups,
  currentProjectGroupId,
  railOptions,
}: ExtraItemsOptions): TabGroupMenuExtraItem[] {
  const items: TabGroupMenuExtraItem[] = [
    {
      id: "background",
      label: trNow("shell.project.background_image"),
      icon: ImagePlus,
    },
    ...(railOptions
      ? [
          {
            id: "project-group",
            label: trNow("shell.project.move_to_group"),
            icon: FolderTree,
            submenu: projectGroupSubmenu(projectGroups, currentProjectGroupId),
          },
          pinned
            ? { id: "unpin", label: trNow("shell.project.unpin"), icon: PinOff }
            : { id: "pin", label: trNow("shell.project.pin"), icon: Pin },
        ]
      : []),
    { id: "reveal", label: revealLabel(), icon: FolderOpen },
    {
      id: "external-editor",
      label: trNow("shell.project.open_editor"),
      icon: AppWindow,
      disabled: externalEditors === null,
      submenu:
        externalEditors === null
          ? [
              {
                kind: "item",
                id: "external-editor:loading",
                label: trNow("shell.project.looking_editors"),
                disabled: true,
              },
            ]
          : externalEditors.length > 0
            ? externalEditors.map((editor) => ({
                kind: "item" as const,
                id: `external-editor:${editor.id}`,
                label: editor.name,
              }))
            : [
                {
                  kind: "item",
                  id: "external-editor:none",
                  label: trNow("shell.project.no_editors"),
                  disabled: true,
                },
              ],
    },
    {
      id: "notifications-mute",
      label: trNow("shell.project.mute"),
      icon: BellOff,
      sepBefore: true,
      disabled: !notificationReady,
      submenu: notificationMuteActions(undefined, trNow),
    },
  ];
  if (canConfigureNotifications) {
    items.push({
      id: "notifications-settings",
      label: trNow("shell.project.notification_settings"),
      icon: Settings,
    });
  }
  if (canRemove) {
    items.push(
      {
        id: "archive",
        label: trNow("shell.project.archive"),
        icon: Archive,
        sepBefore: true,
      },
      {
        id: "delete",
        label: trNow("shell.project.delete"),
        icon: Trash2,
        danger: true,
      },
    );
  }
  return items;
}
