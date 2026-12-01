import { useLocale } from "../../../shared/lib/locale";
import { ExplorerMenu } from "../../files/ui/ExplorerMenu";
import { FileActionError } from "../../files/ui/FileActionError";
import { SurfaceTabsList } from "./SurfaceTabsList";
import { surfaceTabMenuItems } from "./SurfaceTabsMenu";
import type { SurfaceTabsProps } from "./SurfaceTabsTypes";
import { useSurfaceTabMenu } from "./SurfaceTabsMenuState";

export { appendProblems, surfaceTabPresentation } from "./SurfaceTabsPresentation";
export { surfaceTabMenuItems } from "./SurfaceTabsMenu";
export type { SurfaceTabPresentation } from "./SurfaceTabsTypes";

export function SurfaceTabs({
  files,
  trailing,
  ...props
}: SurfaceTabsProps) {
  const { t } = useLocale();
  const {
    menu,
    menuFile,
    openMenu,
    closeMenu,
    onMenuPick,
    fileActionError,
    dismissFileActionError,
  } = useSurfaceTabMenu({
    files,
    onCloseFile: props.onCloseFile,
    onCloseOtherFiles: props.onCloseOtherFiles,
    t,
  });

  return (
    <div className="flex h-9 min-w-0 shrink-0 border-b border-stroke">
      <SurfaceTabsList
        {...props}
        files={files}
        onContextMenu={openMenu}
      />
      {trailing}
      {menu && menuFile ? (
        <ExplorerMenu
          x={menu.x}
          y={menu.y}
          items={surfaceTabMenuItems(menuFile, files.length > 1, t)}
          ariaLabel={t("menu.tab.actions")}
          onPick={onMenuPick}
          onClose={closeMenu}
        />
      ) : null}
      {fileActionError ? (
        <FileActionError
          message={fileActionError}
          onDismiss={dismissFileActionError}
        />
      ) : null}
    </div>
  );
}
