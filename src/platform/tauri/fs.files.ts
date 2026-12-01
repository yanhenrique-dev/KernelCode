import { invoke } from "./fs.core";
import { invokeCommand } from "./commands";
import { open } from "./dialogs";
import { invoke as invokeLocal } from "./invoke";
import { joinPath, slash } from "../../shared/lib/paths";
import { REMOTE_PATH_PREFIX } from "../../shared/lib/remotePaths";
import { loadLocale, t as translate } from "../../shared/lib/locale";
import type {
  DiscoveredSkill,
  ExternalEditor,
  FileMtime,
  FsEntry,
  ProjectFile,
  ProjectLocation,
} from "./fs.core";

const tr = (
  key: Parameters<typeof translate>[1],
  vars?: Record<string, string | number>,
) => translate(loadLocale(), key, vars);

export function resolveProjectLocation(
  path: string,
  identity?: string,
): Promise<ProjectLocation | null> {
  return invoke<ProjectLocation | null>("resolve_project_location", {
    path,
    identity: identity ?? null,
  });
}

export function listExternalEditors(): Promise<ExternalEditor[]> {
  return invoke<ExternalEditor[]>("list_external_editors");
}

export function openInExternalEditor(
  editorId: string,
  cwd: string,
): Promise<void> {
  return invoke<void>("open_in_external_editor", { editorId, cwd });
}

export function listDir(path: string): Promise<FsEntry[]> {
  return invoke<FsEntry[]>("list_dir", { path });
}

export function listSkills(
  cwd: string,
  disabledPaths?: readonly string[] | null,
): Promise<DiscoveredSkill[]> {
  return invoke<DiscoveredSkill[]>("list_skills", {
    cwd,
    disabledPaths: disabledPaths ?? null,
  });
}

export function listProjectFiles(cwd: string): Promise<ProjectFile[]> {
  return invoke<ProjectFile[]>("list_project_files", { cwd });
}

export function createPath(
  parent: string,
  name: string,
  isDir: boolean,
): Promise<string> {
  return invoke<string>("create_path", { parent, name, isDir }).then(slash);
}

export function renamePath(path: string, name: string): Promise<string> {
  return invoke<string>("rename_path", { path, name }).then(slash);
}

export function deletePath(path: string): Promise<void> {
  return invoke<void>("delete_path", { path });
}

export function copyPath(from: string, destParent: string): Promise<string> {
  return invoke<string>("copy_path", { from, destParent }).then(slash);
}

export function movePath(from: string, destParent: string): Promise<string> {
  return invoke<string>("move_path", { from, destParent }).then(slash);
}

/**
 * Paths for files copied in a file manager, on macOS, Linux and Windows.
 * Rejects when the clipboard cannot be read; an empty list means it holds no
 * files.
 */
export function clipboardFilePaths(): Promise<string[]> {
  return invokeCommand("clipboard_file_paths").then((paths) =>
    paths.map(slash),
  );
}

export function revealPath(path: string): Promise<void> {
  return invoke<void>("reveal_path", { path });
}

export function openPathWithDefaultApp(path: string): Promise<void> {
  return invoke<void>("open_path_with_default_app", { path });
}

export function homeDir(): Promise<string> {
  return invokeCommand("home_dir");
}

/**
 * Folders chosen from the system picker. Multi-select is on, so several
 * projects can be opened in one pass; the dialog still returns a bare string
 * when only one was taken.
 */
export async function pickFolders(title = "Open projects"): Promise<string[]> {
  const selected = await open({
    directory: true,
    multiple: true,
    title,
  });
  if (Array.isArray(selected)) {
    return selected.filter((path) => !!path).map(slash);
  }
  return typeof selected === "string" && selected ? [slash(selected)] : [];
}

export async function pickFiles(
  title = tr("mono.composer.attach"),
): Promise<string[] | null> {
  const selected = await open({
    multiple: true,
    directory: false,
    title,
  });
  if (Array.isArray(selected)) {
    const paths = selected
      .filter((path): path is string => Boolean(path))
      .map(slash);
    return paths.length > 0 ? paths : null;
  }
  if (typeof selected === "string" && selected) return [slash(selected)];
  return null;
}

export function statFiles(paths: string[]): Promise<FileMtime[]> {
  if (paths.length === 0) return Promise.resolve([]);
  const groups = new Map<string, string[]>();
  for (const path of paths) {
    const machine = path.startsWith(REMOTE_PATH_PREFIX)
      ? (path.slice(REMOTE_PATH_PREFIX.length).split("/", 1)[0] ?? "")
      : "";
    const group = groups.get(machine) ?? [];
    group.push(path);
    groups.set(machine, group);
  }
  return Promise.all(
    [...groups.values()].map((group) =>
      invoke<FileMtime[]>("stat_files", { paths: group }),
    ),
  ).then((results) => {
    const byPath = new Map(results.flat().map((entry) => [entry.path, entry]));
    return paths.map((path) => byPath.get(path) ?? { path, mtimeMs: null });
  });
}

export function readTextFile(path: string): Promise<string> {
  return invoke<string>("read_text_file", { path });
}

/** Raw bytes for media previews. Arrives as an ArrayBuffer, not base64. */
export async function readBinaryFile(path: string): Promise<Uint8Array> {
  const buffer = await invoke<ArrayBuffer | string>("read_binary_file", {
    path,
  });
  // A connected machine sends the bytes as base64 inside its JSON reply.
  return typeof buffer === "string"
    ? Uint8Array.from(atob(buffer), (char) => char.charCodeAt(0))
    : new Uint8Array(buffer);
}

/**
 * Bytes of an image a project's Markdown document shows. `path` is relative to
 * `root`, and the file is read only if it resolves inside `root`, symlinks
 * included. A connected machine already keeps every read inside its projects.
 */
export function readProjectImage(
  root: string,
  path: string,
): Promise<Uint8Array> {
  if (root.startsWith(REMOTE_PATH_PREFIX))
    return readBinaryFile(joinPath(root, path));
  return invokeLocal<ArrayBuffer>("read_project_image", { root, path }).then(
    (buffer) => new Uint8Array(buffer),
  );
}

export function writeTextFile(path: string, content: string): Promise<void> {
  return invoke<void>("write_text_file", { path, content });
}

/** Persist a base64-encoded PNG produced by the message image export. */
export function savePngImage(path: string, base64: string): Promise<void> {
  return invoke<void>("save_png_image", { path, base64 });
}
