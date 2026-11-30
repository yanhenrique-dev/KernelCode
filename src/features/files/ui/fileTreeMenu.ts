import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { MOD, SHIFT } from "../../../platform/tauri/platform";
import { revealPath } from "../../../platform/tauri/fs";
import { displayPath, parentPath } from "../../../shared/lib/paths";
import { t, type Translate } from "../../../shared/lib/locale";
import { MARK_DELIVERABLE_EVENT } from "../../sessions/model/deliverables";
import type { ExplorerMenuItem } from "./ExplorerMenu";
import { copyText } from "./fileClipboard";

export type Clip = { mode: "copy" | "cut"; path: string; isDir: boolean };
export type MenuTarget = { path: string; isDir: boolean; isRoot: boolean };
export type MenuState = { x: number; y: number; target: MenuTarget };

const enTranslate: Translate = (key, vars) => t("en", key, vars);

/** Non-Latin layouts put the local letter in `key`, so fall back to the physical key. */
export function shortcutLetter(e: ReactKeyboardEvent): string {
  const key = e.key.toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  return /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : key;
}

export function explorerItems(
  target: MenuTarget,
  clip: Clip | null,
  canOpenTerminal: boolean,
  tr: Translate = enTranslate,
): ExplorerMenuItem[] {
  const pasteParent = target.isDir ? target.path : parentPath(target.path);
  const pasteBlocked =
    !!clip?.isDir &&
    (pasteParent === clip.path || pasteParent.startsWith(`${clip.path}/`));
  return [
    {
      kind: "item" as const,
      id: "new-file",
      label: tr("menu.file.new_file"),
    },
    {
      kind: "item" as const,
      id: "new-folder",
      label: tr("menu.file.new_folder"),
    },
    { kind: "sep" },
    {
      kind: "item",
      id: "cut",
      label: tr("menu.file.cut"),
      shortcut: `${MOD}X`,
      disabled: target.isRoot,
    },
    {
      kind: "item",
      id: "copy",
      label: tr("menu.file.copy"),
      shortcut: `${MOD}C`,
      disabled: target.isRoot,
    },
    {
      kind: "item",
      id: "paste",
      label: tr("menu.file.paste"),
      shortcut: `${MOD}V`,
      disabled: pasteBlocked,
    },
    {
      kind: "item",
      id: "duplicate",
      label: tr("menu.file.duplicate"),
      disabled: target.isRoot,
    },
    { kind: "sep" },
    {
      kind: "item",
      id: "copy-path",
      label: tr("menu.file.copy_path"),
      shortcut: `${MOD}${SHIFT}C`,
    },
    { kind: "item", id: "copy-relative-path", label: tr("menu.file.copy_relative_path") },
    {
      kind: "item",
      id: "mark-deliverable",
      label: tr("deliverable.mark"),
      disabled: target.isDir,
    },
    { kind: "sep" },
    {
      kind: "item",
      id: "rename",
      label: tr("menu.file.rename"),
      shortcut: "F2",
      disabled: target.isRoot,
    },
    {
      kind: "item",
      id: "delete",
      label: tr("menu.file.delete"),
      shortcut: "⌫",
      disabled: target.isRoot,
      danger: true,
    },
    { kind: "sep" },
    ...(canOpenTerminal
      ? [
          {
            kind: "item" as const,
            id: "open-terminal",
            label: tr("menu.file.open_terminal"),
          },
        ]
      : []),
    { kind: "item", id: "reveal", label: tr("shell.project.open_containing_folder") },
  ];
}

export type ExplorerActionHandlers = {
  cwd: string;
  startCreate: (isDir: boolean, atPath: string | null) => void;
  startRename: (path: string) => void;
  setClip: (clip: Clip | null) => void;
  pasteAt: (path: string) => Promise<void>;
  duplicateAt: (path: string) => Promise<void>;
  removeEntry: (path: string) => Promise<void>;
  run: (work: () => Promise<void>) => Promise<void>;
  onOpenTerminal?: (cwd: string) => void;
};

export async function runExplorerAction(
  id: string,
  target: MenuTarget,
  actions: ExplorerActionHandlers,
): Promise<void> {
  switch (id) {
    case "new-file":
      actions.startCreate(false, target.path);
      return;
    case "new-folder":
      actions.startCreate(true, target.path);
      return;
    case "cut":
      if (target.isRoot) return;
      actions.setClip({ mode: "cut", path: target.path, isDir: target.isDir });
      return;
    case "copy":
      if (target.isRoot) return;
      actions.setClip({ mode: "copy", path: target.path, isDir: target.isDir });
      return;
    case "paste":
      await actions.run(() => actions.pasteAt(target.path));
      return;
    case "duplicate":
      await actions.run(() => actions.duplicateAt(target.path));
      return;
    case "copy-path":
      await copyText(target.path);
      return;
    case "copy-relative-path":
      await copyText(displayPath(target.path, actions.cwd));
      return;
    case "mark-deliverable":
      window.dispatchEvent(
        new CustomEvent(MARK_DELIVERABLE_EVENT, {
          detail: { path: target.path },
        }),
      );
      return;
    case "rename":
      actions.startRename(target.path);
      return;
    case "delete":
      await actions.run(() => actions.removeEntry(target.path));
      return;
    case "reveal":
      await actions.run(() => revealPath(target.path));
      return;
    case "open-terminal":
      actions.onOpenTerminal?.(
        target.isDir ? target.path : parentPath(target.path),
      );
      return;
  }
}
