import type { ComponentProps } from "react";

import { SearchableProjectPicker } from "../../features/projects/ui/SearchableProjectPicker";
import { useProjectMenu } from "./useProjectMenu";

export type RemoveProjectHandler = (
  path: string,
  options: { purgeData: boolean },
) => void;

/**
 * The project picker plus its right-click menu. Shared by the sidebar header
 * and the compact rail, which only differ in the picker's own presentation.
 */
export function SearchableProjectPickerWithMenu({
  onRemoveProject,
  onOpenNotificationSettings,
  ...pickerProps
}: Omit<
  ComponentProps<typeof SearchableProjectPicker>,
  "onProjectContextMenu" | "projectMenuActive"
> & {
  onRemoveProject?: RemoveProjectHandler;
  onOpenNotificationSettings?: (projectPath?: string) => void;
}) {
  const projectMenu = useProjectMenu({
    onRemoveProject,
    onOpenNotificationSettings,
  });
  return (
    <>
      <SearchableProjectPicker
        {...pickerProps}
        onProjectContextMenu={projectMenu.open}
        projectMenuActive={projectMenu.isActive}
      />
      {projectMenu.element}
    </>
  );
}
