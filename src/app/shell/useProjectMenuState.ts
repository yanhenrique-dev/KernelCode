import { useEffect, useRef, useState } from "react";
import { projectKey } from "../../shared/lib/paths";
import { subscribeProjectPathsChanged } from "../../features/projects/model/recents";
import {
  createProjectGroup,
  loadProjectGroups,
  saveProjectGroups,
  setProjectGroupAssignment,
} from "../../features/projects/model/projectGroups";
import type { NotificationProject } from "../../features/notifications/model/notificationProjects";

export type ProjectMenuPoint = { x: number; y: number };

export type ProjectMenuPosition = ProjectMenuPoint & {
  path: string;
  projectKey: string;
};

export type ProjectGroupMenuPosition = ProjectMenuPoint & { id: string };

export type ProjectNotificationMenuPosition = ProjectMenuPoint & {
  path: string;
  project: NotificationProject;
};

export type ProjectMenuRemoval = { path: string; name: string };

export type ProjectMenuBackground = { project: string; name: string };

/**
 * Owns where each project menu sits, the element to refocus when it closes,
 * and the dismissal transitions shared by every project and group surface.
 */
export function useProjectMenuState(onOpen?: () => void) {
  const [projectMenu, setProjectMenu] = useState<ProjectMenuPosition | null>(
    null,
  );
  const [groupMenu, setGroupMenu] = useState<ProjectGroupMenuPosition | null>(
    null,
  );
  const [notificationMenu, setNotificationMenu] =
    useState<ProjectNotificationMenuPosition | null>(null);
  const [removing, setRemoving] = useState<ProjectMenuRemoval | null>(null);
  const [backgroundProject, setBackgroundProject] =
    useState<ProjectMenuBackground | null>(null);
  const [menuError, setMenuError] = useState<string | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  // The menus render straight from storage; re-render when it changes.
  const [, setStorageRevision] = useState(0);

  useEffect(
    () =>
      subscribeProjectPathsChanged(() =>
        setStorageRevision((revision) => revision + 1),
      ),
    [],
  );

  const menuPath = projectMenu?.path;
  useEffect(() => {
    setMenuError(null);
  }, [menuPath]);

  const captureTrigger = (element?: HTMLElement | null) => {
    trigger.current =
      element ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
  };

  const restoreFocus = () => trigger.current?.focus();

  const closeNotificationMenu = () => {
    setNotificationMenu(null);
    restoreFocus();
  };

  const closeProjectMenu = () => {
    setProjectMenu(null);
    restoreFocus();
  };

  const closeGroupMenu = () => {
    setGroupMenu(null);
    restoreFocus();
  };

  const open = (
    path: string,
    x: number,
    y: number,
    triggerElement?: HTMLElement | null,
  ) => {
    captureTrigger(triggerElement);
    onOpen?.();
    setGroupMenu(null);
    setNotificationMenu(null);
    setProjectMenu({ x, y, path, projectKey: projectKey(path) });
  };

  const openGroupMenu = (id: string, x: number, y: number) => {
    captureTrigger();
    onOpen?.();
    setProjectMenu(null);
    setNotificationMenu(null);
    setGroupMenu({ x, y, id });
  };

  const createGroup = (x: number, y: number, projectPath?: string) => {
    const current = loadProjectGroups();
    const group = createProjectGroup(current);
    if (!saveProjectGroups([...current, group])) return;
    if (projectPath) setProjectGroupAssignment(projectPath, group.id);
    else captureTrigger();
    setGroupMenu({ x, y, id: group.id });
  };

  const close = () => {
    setProjectMenu(null);
    setGroupMenu(null);
    setNotificationMenu(null);
  };

  const dismiss = () => {
    close();
    setRemoving(null);
    setBackgroundProject(null);
  };

  return {
    projectMenu,
    setProjectMenu,
    menuPath,
    groupMenu,
    setGroupMenu,
    notificationMenu,
    setNotificationMenu,
    removing,
    setRemoving,
    backgroundProject,
    setBackgroundProject,
    menuError,
    setMenuError,
    open,
    openGroupMenu,
    createGroup,
    close,
    dismiss,
    closeProjectMenu,
    closeGroupMenu,
    closeNotificationMenu,
    restoreFocus,
  };
}
