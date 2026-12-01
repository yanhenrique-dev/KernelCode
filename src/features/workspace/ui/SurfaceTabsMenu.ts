import { t, type Translate } from "../../../shared/lib/locale";
import type { ExplorerMenuItem } from "../../files/ui/ExplorerMenu";
import {
  isChangesTab,
  isFilesystemTab,
  type FilePaneTab,
} from "../model/layout";

const enTranslate: Translate = (key, vars) => t("en", key, vars);

export function surfaceTabMenuItems(
  file: FilePaneTab,
  canCloseOthers = true,
  tr: Translate = enTranslate,
): ExplorerMenuItem[] {
  const close: ExplorerMenuItem = {
    kind: "item",
    id: "close",
    label: tr("menu.tab.close"),
  };
  const closeOthers: ExplorerMenuItem = {
    kind: "item",
    id: "close-others",
    label: tr("menu.tab.close_others"),
    disabled: !canCloseOthers,
  };
  if (!isFilesystemTab(file) || isChangesTab(file)) {
    return [close, closeOthers];
  }

  return [
    { kind: "item", id: "open-default", label: tr("menu.file.open_default") },
    { kind: "item", id: "reveal", label: tr("shell.project.open_containing_folder") },
    { kind: "sep" },
    { kind: "item", id: "copy-path", label: tr("menu.file.copy_path") },
    {
      kind: "item",
      id: "copy-relative-path",
      label: tr("menu.file.copy_relative_path"),
    },
    { kind: "item", id: "copy-name", label: tr("menu.file.copy_name") },
    { kind: "sep" },
    close,
    closeOthers,
  ];
}
