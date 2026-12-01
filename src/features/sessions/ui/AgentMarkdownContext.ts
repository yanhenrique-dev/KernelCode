import { createContext, type MouseEvent as ReactMouseEvent } from "react";
import type { ExplorerMenuItem } from "../../files/ui/ExplorerMenu";
import type { EditorNavigation, OpenFileFn } from "../../search/model/search";
import { loadLocale, t as tStatic } from "../../../shared/lib/locale";

export type FileLinkMenu = {
  x: number;
  y: number;
  path: string;
  navigation?: EditorNavigation;
};

export type FileContextMenuHandler = (
  event: ReactMouseEvent,
  path: string,
  navigation?: EditorNavigation,
) => void;

export const FileOpenContext = createContext<{
  cwd?: string;
  onOpenFile?: OpenFileFn;
  onFileContextMenu?: FileContextMenuHandler;
  /**
   * The Markdown file a preview shows and the project it may load images
   * from. Unset in chat, where images keep their own rules.
   */
  documentImages?: { documentPath: string; root: string };
}>({});

export const RemoteMediaContext = createContext(false);
/** Show local images and videos a reply links to, rather than the links. */
export const LocalMediaContext = createContext(false);

export const MarkdownCommit = createContext<
  ((index: number, content: string) => void) | null
>(null);

const trNow = (
  key: Parameters<typeof tStatic>[1],
  vars?: Record<string, string | number>,
) => tStatic(loadLocale(), key, vars);

export function fileLinkMenuItems(
  canOpenInKernelCode: boolean,
  canCopyRelativePath: boolean,
): ExplorerMenuItem[] {
  return [
    {
      kind: "item",
      id: "open-kernelcode",
      label: trNow("menu.file.open_kernelcode"),
      disabled: !canOpenInKernelCode,
    },
    {
      kind: "item",
      id: "open-default",
      label: trNow("menu.file.open_default"),
    },
    {
      kind: "item",
      id: "reveal",
      label: trNow("shell.project.open_containing_folder"),
    },
    { kind: "sep" },
    { kind: "item", id: "copy-path", label: trNow("menu.file.copy_path") },
    ...(canCopyRelativePath
      ? [
          {
            kind: "item" as const,
            id: "copy-relative-path",
            label: trNow("menu.file.copy_relative_path"),
          },
        ]
      : []),
  ];
}

export type { OpenFileFn };
