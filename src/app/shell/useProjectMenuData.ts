import { useEffect, useState } from "react";
import {
  listExternalEditors,
  type ExternalEditor,
} from "../../platform/tauri/fs";
import { useTabGroupLogos } from "../../features/projects/hooks/useTabGroupLogos";
import { knownNotificationProject } from "../../features/notifications/model/notificationProjects";
import { useProjectNotificationPreferences } from "../../features/notifications/hooks/useProjectNotificationPreferences";
import { useNotificationProjects } from "../../features/notifications/hooks/useNotificationProjects";
import { notificationMuteStatus } from "../../features/notifications/ui/notificationMuteActions";
import { trNow } from "./projectMenuItems";

/**
 * The stored appearance and notification state the project menu renders, read
 * through the hooks that keep it fresh while the menu is open.
 */
export function useProjectMenuData(menuPath: string | undefined) {
  const [externalEditors, setExternalEditors] = useState<
    ExternalEditor[] | null
  >(null);

  useEffect(() => {
    let active = true;
    void listExternalEditors()
      .then((installed) => {
        if (active)
          setExternalEditors(Array.isArray(installed) ? installed : []);
      })
      .catch(() => {
        if (active) setExternalEditors([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const groupLogos = useTabGroupLogos();
  const notificationPreferences = useProjectNotificationPreferences();
  useNotificationProjects(menuPath ? [menuPath] : []);
  const readyNotificationProject = menuPath
    ? knownNotificationProject(menuPath)
    : undefined;
  const menuMuteStatus = readyNotificationProject
    ? notificationMuteStatus(
        notificationPreferences[readyNotificationProject.id],
        trNow,
      )
    : null;

  return {
    externalEditors,
    groupLogos,
    readyNotificationProject,
    menuMuteStatus,
  };
}
