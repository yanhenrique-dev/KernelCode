import { basename, projectName } from "../../shared/lib/paths";
import type { ExternalEditor } from "../../platform/tauri/fs";
import {
  loadPinnedProjects,
  sameProjectPath,
} from "../../features/projects/model/recents";
import {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  loadTabGroupMascots,
  resolveTabGroupColor,
  resolveTabGroupColorIndex,
  resolveTabGroupCustomColor,
  resolveTabGroupLabel,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
  saveTabGroupColor,
  saveTabGroupCustomColor,
  saveTabGroupLabel,
  saveTabGroupMascot,
} from "../../features/workspace/model/tabGroups";
import {
  deleteProjectGroup,
  loadProjectGroupAssignments,
  loadProjectGroups,
  projectGroupColor,
  projectGroupIdForPath,
  updateProjectGroup,
} from "../../features/projects/model/projectGroups";
import { TabGroupMenu } from "../../features/workspace/ui/TabGroupMenu";
import { RemoveProjectDialog } from "../../features/projects/ui/RemoveProjectDialog";
import { ProjectBackgroundDialog } from "../../features/projects/ui/ProjectBackgroundDialog";
import { NotificationMuteDatePicker } from "../../features/notifications/ui/NotificationMuteDatePicker";
import { Popover } from "../../shared/ui/Popover";
import { BellOff, Trash2 } from "../../shared/ui/icons";
import { t, loadLocale } from "../../shared/lib/locale";
import { projectMenuExtraItems, trNow } from "./projectMenuItems";
import type {
  ProjectGroupMenuPosition,
  ProjectMenuBackground,
  ProjectMenuPosition,
  ProjectMenuRemoval,
  ProjectNotificationMenuPosition,
} from "./useProjectMenuState";

type ProjectMenuSurfaceProps = {
  menu: ProjectMenuPosition;
  groupLabels: Record<string, string>;
  groupLogos: Record<string, string>;
  menuMuteStatus: string | null;
  externalEditors: ExternalEditor[] | null;
  canRemove: boolean;
  canConfigureNotifications: boolean;
  notificationReady: boolean;
  railOptions: boolean;
  menuError: string | null;
  onClose: () => void;
  onPick: (action: string) => void | boolean;
};

/** The appearance controls plus project rows for one open project menu. */
export function ProjectMenuSurface({
  menu,
  groupLabels,
  groupLogos,
  menuMuteStatus,
  externalEditors,
  canRemove,
  canConfigureNotifications,
  notificationReady,
  railOptions,
  menuError,
  onClose,
  onPick,
}: ProjectMenuSurfaceProps) {
  const key = menu.projectKey;
  const colors = loadTabGroupColors();
  const customColors = loadTabGroupCustomColors();
  return (
    <TabGroupMenu
      x={menu.x}
      y={menu.y}
      groupId={key}
      label={resolveTabGroupLabel(key, groupLabels, basename(menu.path))}
      colorIndex={resolveTabGroupColorIndex(key, colors, customColors)}
      customColor={resolveTabGroupCustomColor(key, customColors)}
      currentColor={resolveTabGroupColor(
        key,
        colors,
        customColors,
        projectName(menu.path),
      )}
      logoPath={resolveTabGroupLogo(key, groupLogos)}
      logoProject={menu.path}
      mascotName={resolveTabGroupMascot(key, loadTabGroupMascots())}
      mascotProject={projectName(menu.path)}
      onRename={saveTabGroupLabel}
      onColorChange={saveTabGroupColor}
      onCustomColorChange={saveTabGroupCustomColor}
      onMascotChange={saveTabGroupMascot}
      onLogoChange={() => {}}
      onPick={() => {}}
      onClose={onClose}
      showActions={false}
      leadingAction={
        menuMuteStatus
          ? {
              id: "notifications-resume",
              label: trNow("shell.project.resume_notifications"),
              description: menuMuteStatus,
              icon: BellOff,
            }
          : undefined
      }
      extraItems={projectMenuExtraItems({
        pinned: loadPinnedProjects().some((pinned) =>
          sameProjectPath(pinned, menu.path),
        ),
        canRemove,
        canConfigureNotifications,
        notificationReady,
        externalEditors,
        projectGroups: loadProjectGroups(),
        currentProjectGroupId: projectGroupIdForPath(
          menu.path,
          loadProjectGroupAssignments(),
        ),
        railOptions,
      })}
      footer={
        menuError ? (
          <p role="alert" className="px-2 py-1 text-xs text-red-400">
            {menuError}
          </p>
        ) : null
      }
      onExtraPick={onPick}
    />
  );
}

type ProjectGroupMenuSurfaceProps = {
  menu: ProjectGroupMenuPosition;
  onClose: () => void;
};

/** Appearance controls for a saved project group, plus its delete row. */
export function ProjectGroupMenuSurface({
  menu,
  onClose,
}: ProjectGroupMenuSurfaceProps) {
  const group = loadProjectGroups().find((item) => item.id === menu.id);
  if (!group) return null;
  return (
    <TabGroupMenu
      x={menu.x}
      y={menu.y}
      groupId={group.id}
      label={group.name}
      colorIndex={group.colorIndex ?? null}
      customColor={group.customColor ?? null}
      currentColor={projectGroupColor(group)}
      logoPath={null}
      mascotName={group.mascot ?? null}
      mascotProject={group.id}
      onRename={(_, name) =>
        updateProjectGroup(group.id, (current) => ({
          ...current,
          name: name.trim() || current.name,
        }))
      }
      onColorChange={(_, colorIndex) =>
        updateProjectGroup(group.id, (current) => ({
          ...current,
          colorIndex: colorIndex ?? undefined,
          customColor: undefined,
        }))
      }
      onCustomColorChange={(_, customColor) =>
        updateProjectGroup(group.id, (current) => ({
          ...current,
          colorIndex: undefined,
          customColor,
        }))
      }
      onMascotChange={(_, mascot) =>
        updateProjectGroup(group.id, (current) => ({
          ...current,
          mascot: mascot ?? undefined,
        }))
      }
      onLogoChange={() => {}}
      onPick={() => {}}
      onClose={onClose}
      showActions={false}
      ariaLabel={t(loadLocale(), "shell.project.group_actions")}
      extraItems={[
        {
          id: "delete-project-group",
          label: trNow("shell.project.delete_group"),
          description: trNow("shell.project.projects_ungrouped"),
          icon: Trash2,
          danger: true,
        },
      ]}
      onExtraPick={(action) =>
        action === "delete-project-group"
          ? deleteProjectGroup(group.id)
          : undefined
      }
    />
  );
}

type ProjectMenuNotificationPickerProps = {
  menu: ProjectNotificationMenuPosition | null;
  onClose: () => void;
};

/** The custom mute-date popover opened from the project menu or Inbox. */
export function ProjectMenuNotificationPicker({
  menu,
  onClose,
}: ProjectMenuNotificationPickerProps) {
  return (
    <Popover
      open={!!menu}
      anchor={menu ? { x: menu.x, y: menu.y } : null}
      gap={0}
      width={280}
      role="dialog"
      aria-label={trNow("shell.project.mute_project")}
      onDismiss={onClose}
      className="space-y-1 overflow-y-auto p-3"
    >
      {menu ? (
        <>
          <p
            className="truncate px-1 text-xs font-medium text-content/85"
            title={menu.project.name}
          >
            {menu.project.name}
          </p>
          <NotificationMuteDatePicker
            key={menu.path}
            projectIds={[menu.project.id]}
            onCancel={onClose}
            onChanged={onClose}
          />
        </>
      ) : null}
    </Popover>
  );
}

type ProjectMenuDialogsProps = {
  removing: ProjectMenuRemoval | null;
  backgroundProject: ProjectMenuBackground | null;
  onConfirmRemoval: () => void;
  onCancelRemoval: () => void;
  onCloseBackground: () => void;
};

/** Destructive and appearance dialogs launched from the project menu. */
export function ProjectMenuDialogs({
  removing,
  backgroundProject,
  onConfirmRemoval,
  onCancelRemoval,
  onCloseBackground,
}: ProjectMenuDialogsProps) {
  return (
    <>
      {removing ? (
        <RemoveProjectDialog
          name={removing.name}
          path={removing.path}
          onConfirm={onConfirmRemoval}
          onCancel={onCancelRemoval}
        />
      ) : null}
      {backgroundProject ? (
        <ProjectBackgroundDialog
          project={backgroundProject.project}
          name={backgroundProject.name}
          onClose={onCloseBackground}
        />
      ) : null}
    </>
  );
}
