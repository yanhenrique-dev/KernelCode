import { useState } from "react";
import type { Translate } from "../../../shared/lib/locale";
import { logError } from "../../../shared/lib/log";
import type { FilePaneTab } from "../model/layout";
import { surfaceTabAction } from "./SurfaceTabsActions";
import type { SurfaceTabMenu } from "./SurfaceTabsTypes";

export function useSurfaceTabMenu({
  files,
  onCloseFile,
  onCloseOtherFiles,
  t,
}: {
  files: FilePaneTab[];
  onCloseFile: (fileId: string) => void;
  onCloseOtherFiles: (fileId: string) => void;
  t: Translate;
}) {
  const [menu, setMenu] = useState<SurfaceTabMenu | null>(null);
  const [fileActionError, setFileActionError] = useState<string | null>(null);
  const menuFile = menu
    ? files.find((file) => file.id === menu.fileId)
    : undefined;

  const openMenu = (fileId: string, x: number, y: number) => {
    setMenu({ x, y, fileId });
  };

  const closeMenu = () => setMenu(null);

  const onMenuPick = (id: string) => {
    if (!menuFile) return;
    setMenu(null);
    setFileActionError(null);
    if (id === "close") {
      onCloseFile(menuFile.id);
      return;
    }
    if (id === "close-others") {
      onCloseOtherFiles(menuFile.id);
      return;
    }

    const action = surfaceTabAction(menuFile, id);
    if (!action) return;
    void action.catch((error) => {
      logError(`Failed to run file-tab action ${id}:`, error);
      setFileActionError(
        t(
          id === "open-default"
            ? "surface.tabs.open_failed"
            : "surface.tabs.action_failed",
          { error: String(error) },
        ),
      );
    });
  };

  return {
    menu,
    menuFile,
    openMenu,
    closeMenu,
    onMenuPick,
    fileActionError,
    dismissFileActionError: () => setFileActionError(null),
  };
}
