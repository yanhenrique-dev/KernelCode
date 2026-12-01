import { basename } from "../../shared/lib/paths";
import {
  openInExternalEditor,
  revealPath,
  type ExternalEditor,
} from "../../platform/tauri/fs";
import { toggleProjectPin } from "../../features/projects/model/recents";
import { setProjectGroupAssignment } from "../../features/projects/model/projectGroups";
import { resolveTabGroupLabel } from "../../features/workspace/model/tabGroups";
import { updateNotificationPreferences } from "../../features/notifications/model/notificationPreferences";
import { notificationMuteDeadline } from "../../features/notifications/ui/notificationMuteActions";
import type { NotificationProject } from "../../features/notifications/model/notificationProjects";
import { trNow } from "./projectMenuItems";
import type {
  ProjectMenuBackground,
  ProjectMenuPosition,
  ProjectMenuRemoval,
  ProjectNotificationMenuPosition,
} from "./useProjectMenuState";

type Options = {
  projectMenu: ProjectMenuPosition | null;
  readyNotificationProject: NotificationProject | undefined;
  externalEditors: ExternalEditor[] | null;
  groupLabels: Record<string, string>;
  onRemoveProject?: (path: string, options: { purgeData: boolean }) => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  removing: ProjectMenuRemoval | null;
  createGroup: (x: number, y: number, projectPath?: string) => void;
  setProjectMenu: (menu: null) => void;
  setNotificationMenu: (menu: ProjectNotificationMenuPosition) => void;
  setRemoving: (removal: ProjectMenuRemoval | null) => void;
  setBackgroundProject: (background: ProjectMenuBackground | null) => void;
  setMenuError: (message: string) => void;
  restoreFocus: () => void;
};

/** The project menu's commands, plus the confirmations they open. */
export function useProjectMenuActions({
  projectMenu,
  readyNotificationProject,
  externalEditors,
  groupLabels,
  onRemoveProject,
  onOpenNotificationSettings,
  removing,
  createGroup,
  setProjectMenu,
  setNotificationMenu,
  setRemoving,
  setBackgroundProject,
  setMenuError,
  restoreFocus,
}: Options) {
  const onPick = (action: string) => {
    if (!projectMenu) return;
    const { path, projectKey: key } = projectMenu;
    if (action === "project-group:new") {
      createGroup(projectMenu.x, projectMenu.y, path);
    } else if (action === "project-group:none") {
      setProjectGroupAssignment(path, null);
    } else if (action.startsWith("project-group:")) {
      setProjectGroupAssignment(path, action.slice("project-group:".length));
    } else if (action === "mute:custom") {
      if (!readyNotificationProject) return false;
      setNotificationMenu({
        ...projectMenu,
        project: readyNotificationProject,
      });
    } else if (
      action.startsWith("mute:") ||
      action === "notifications-resume"
    ) {
      if (!readyNotificationProject) return false;
      const mutedUntil = notificationMuteDeadline(action);
      if (action !== "notifications-resume" && mutedUntil === undefined)
        return false;
      try {
        updateNotificationPreferences([readyNotificationProject.id], {
          mutedUntil,
        });
      } catch {
        setMenuError(trNow("shell.project.notifications_error"));
        return false;
      }
    } else if (action.startsWith("external-editor:")) {
      const editorId = action.slice("external-editor:".length);
      if (!externalEditors?.some((editor) => editor.id === editorId))
        return false;
      void openInExternalEditor(editorId, path)
        .then(() => {
          setProjectMenu(null);
          restoreFocus();
        })
        .catch((error: unknown) => {
          setMenuError(error instanceof Error ? error.message : String(error));
        });
      return false;
    } else if (action === "notifications-settings") {
      onOpenNotificationSettings?.(path);
    } else if (action === "pin" || action === "unpin") {
      toggleProjectPin(path);
    } else if (action === "background") {
      setBackgroundProject({
        project: key,
        name: resolveTabGroupLabel(key, groupLabels, basename(path)),
      });
    } else if (action === "reveal") void revealPath(path);
    else if (action === "archive") {
      onRemoveProject?.(path, { purgeData: false });
    } else if (action === "delete") {
      setRemoving({
        path,
        name: resolveTabGroupLabel(key, groupLabels, basename(path)),
      });
    }
  };

  const confirmRemoval = () => {
    if (!removing) return;
    setProjectGroupAssignment(removing.path, null);
    onRemoveProject?.(removing.path, { purgeData: true });
    setRemoving(null);
    restoreFocus();
  };

  const cancelRemoval = () => {
    setRemoving(null);
    restoreFocus();
  };

  const closeBackground = () => {
    setBackgroundProject(null);
    restoreFocus();
  };

  return {
    onPick,
    confirmRemoval,
    cancelRemoval,
    closeBackground,
  };
}
