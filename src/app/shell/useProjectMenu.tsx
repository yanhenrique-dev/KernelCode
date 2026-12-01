import type { ReactNode } from "react";
import { loadTabGroupLabels } from "../../features/workspace/model/tabGroups";
import { useProjectMenuActions } from "./useProjectMenuActions";
import { useProjectMenuData } from "./useProjectMenuData";
import { useProjectMenuState } from "./useProjectMenuState";
import {
  ProjectGroupMenuSurface,
  ProjectMenuDialogs,
  ProjectMenuNotificationPicker,
  ProjectMenuSurface,
} from "./projectMenuSurfaces";

type Options = {
  onRemoveProject?: (path: string, options: { purgeData: boolean }) => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  /** Called when a project or group menu opens, so hosts can close sibling menus. */
  onOpen?: () => void;
  /** Groups and pins only arrange the project rail; layouts without one
   * leave them out. */
  railOptions?: boolean;
};

/**
 * Right-click menu for a project: appearance, groups, pinning, editors,
 * notifications, and removal. Shared by the project rail and the project
 * pickers shown while the rail is hidden. Every change lands in storage,
 * which announces it through `subscribeProjectPathsChanged`.
 */
export function useProjectMenu({
  onRemoveProject,
  onOpenNotificationSettings,
  onOpen,
  railOptions = true,
}: Options) {
  const state = useProjectMenuState(onOpen);
  const {
    externalEditors,
    groupLogos,
    readyNotificationProject,
    menuMuteStatus,
  } = useProjectMenuData(state.menuPath);
  const groupLabels = state.projectMenu ? loadTabGroupLabels() : {};
  const actions = useProjectMenuActions({
    projectMenu: state.projectMenu,
    readyNotificationProject,
    externalEditors,
    groupLabels,
    onRemoveProject,
    onOpenNotificationSettings,
    removing: state.removing,
    createGroup: state.createGroup,
    setProjectMenu: state.setProjectMenu,
    setNotificationMenu: state.setNotificationMenu,
    setRemoving: state.setRemoving,
    setBackgroundProject: state.setBackgroundProject,
    setMenuError: state.setMenuError,
    restoreFocus: state.restoreFocus,
  });

  const element: ReactNode = (
    <>
      {state.projectMenu ? (
        <ProjectMenuSurface
          menu={state.projectMenu}
          groupLabels={groupLabels}
          groupLogos={groupLogos}
          menuMuteStatus={menuMuteStatus}
          externalEditors={externalEditors}
          canRemove={Boolean(onRemoveProject)}
          canConfigureNotifications={Boolean(onOpenNotificationSettings)}
          notificationReady={Boolean(readyNotificationProject)}
          railOptions={railOptions}
          menuError={state.menuError}
          onClose={state.closeProjectMenu}
          onPick={actions.onPick}
        />
      ) : null}
      {state.groupMenu ? (
        <ProjectGroupMenuSurface
          menu={state.groupMenu}
          onClose={state.closeGroupMenu}
        />
      ) : null}
      <ProjectMenuNotificationPicker
        menu={state.notificationMenu}
        onClose={state.closeNotificationMenu}
      />
      <ProjectMenuDialogs
        removing={state.removing}
        backgroundProject={state.backgroundProject}
        onConfirmRemoval={actions.confirmRemoval}
        onCancelRemoval={actions.cancelRemoval}
        onCloseBackground={actions.closeBackground}
      />
    </>
  );

  return {
    open: state.open,
    openGroupMenu: state.openGroupMenu,
    createGroup: state.createGroup,
    close: state.close,
    dismiss: state.dismiss,
    isOpen: state.projectMenu != null,
    /** True while any menu or dialog opened from the project menu is showing. */
    isActive:
      state.projectMenu != null ||
      state.groupMenu != null ||
      state.notificationMenu != null ||
      state.removing != null ||
      state.backgroundProject != null,
    element,
  };
}
