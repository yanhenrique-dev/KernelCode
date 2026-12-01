import { useCallback, useState } from "react";
import { ExplorerMenu } from "../../files/ui/ExplorerMenu";
import { FileActionError } from "../../files/ui/FileActionError";
import { useLocale } from "../../../shared/lib/locale";
import { displayPath } from "../../../shared/lib/paths";
import { logError } from "../../../shared/lib/log";
import {
  fileLinkMenuItems,
  type FileContextMenuHandler,
  type FileLinkMenu,
  type OpenFileFn,
} from "./AgentMarkdownContext";
import {
  copyText,
  openPathWithDefaultApp,
  revealPath,
} from "./AgentMarkdownPlatform";

export function useMarkdownFileMenu({
  cwd,
  onOpenFile,
}: {
  cwd?: string;
  onOpenFile?: OpenFileFn;
}) {
  const { t } = useLocale();
  const [fileMenu, setFileMenu] = useState<FileLinkMenu | null>(null);
  const [fileActionError, setFileActionError] = useState<string | null>(null);
  const onFileContextMenu = useCallback<FileContextMenuHandler>(
    (event, path, navigation) => {
      event.preventDefault();
      event.stopPropagation();
      setFileMenu({ x: event.clientX, y: event.clientY, path, navigation });
    },
    [],
  );

  const onFileMenuPick = (id: string) => {
    if (!fileMenu) return;
    const path = fileMenu.path;
    setFileMenu(null);
    setFileActionError(null);

    if (id === "open-kernelcode") {
      if (fileMenu.navigation) onOpenFile?.(path, fileMenu.navigation);
      else onOpenFile?.(path);
      return;
    }

    let action: Promise<void>;
    switch (id) {
      case "open-default":
        action = openPathWithDefaultApp(path);
        break;
      case "reveal":
        action = revealPath(path);
        break;
      case "copy-path":
        action = copyText(path);
        break;
      case "copy-relative-path":
        action = copyText(displayPath(path, cwd));
        break;
      default:
        return;
    }
    void action.catch((error) => {
      logError(`Failed to run file-link action ${id}:`, error);
      setFileActionError(
        id === "open-default"
          ? t("surface.tabs.open_failed", { error: String(error) })
          : t("surface.tabs.action_failed", { error: String(error) }),
      );
    });
  };

  return {
    fileMenu,
    fileActionError,
    onFileContextMenu,
    onFileMenuPick,
    dismissFileMenu: () => setFileMenu(null),
    dismissFileError: () => setFileActionError(null),
  };
}

export function MarkdownFileMenu({
  cwd,
  onOpenFile,
  fileMenu,
  fileActionError,
  onPick,
  onClose,
  onDismissError,
}: {
  cwd?: string;
  onOpenFile?: OpenFileFn;
  fileMenu: FileLinkMenu | null;
  fileActionError: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
  onDismissError: () => void;
}) {
  const { t } = useLocale();
  return (
    <>
      {fileMenu ? (
        <ExplorerMenu
          x={fileMenu.x}
          y={fileMenu.y}
          items={fileLinkMenuItems(!!onOpenFile, !!cwd)}
          ariaLabel={t("menu.file.link_actions")}
          onPick={onPick}
          onClose={onClose}
        />
      ) : null}
      {fileActionError ? (
        <FileActionError message={fileActionError} onDismiss={onDismissError} />
      ) : null}
    </>
  );
}
