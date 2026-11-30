import { convertFileSrc, invoke } from "../../../platform/tauri/invoke";
import { open } from "../../../platform/tauri/dialogs";
import { t, loadLocale } from "../../../shared/lib/locale";
import { loadChatBackgroundSource } from "../../settings/model/appearance";
import { profileBackgroundImagePaths } from "../../settings/model/chatBackground/profiles";
import { projectChatBackgroundImagePaths } from "./projectChatBackground";

const trNow = (
  key: Parameters<typeof t>[1],
  vars?: Record<string, string | number>,
) => t(loadLocale(), key, vars);

async function savePickedImage(
  sourcePath: string,
  project?: string,
): Promise<string> {
  // The Rust host opens, optimizes and stores the image; the webview only
  // passes the path the user picked.
  return project
    ? invoke<string>("save_project_chat_background", { project, sourcePath })
    : invoke<string>("save_chat_background", { sourcePath });
}

export async function pickAndSaveChatBackground(): Promise<string | null> {
  const sourcePath = await open({
    multiple: false,
    directory: false,
    title: trNow("dialogs.choose_chat_background"),
    filters: [
      {
        name: trNow("dialogs.images_filter"),
        extensions: ["png", "jpg", "jpeg", "gif", "webp"],
      },
    ],
  });
  if (typeof sourcePath !== "string" || !sourcePath) return null;
  return savePickedImage(sourcePath);
}

export function removeChatBackground(): Promise<void> {
  return invoke<void>("remove_chat_background");
}

export async function pickAndSaveProjectChatBackground(
  project: string,
): Promise<string | null> {
  const sourcePath = await open({
    multiple: false,
    directory: false,
    title: trNow("dialogs.choose_project_background"),
    filters: [
      {
        name: trNow("dialogs.images_filter"),
        extensions: ["png", "jpg", "jpeg", "gif", "webp"],
      },
    ],
  });
  if (typeof sourcePath !== "string" || !sourcePath) return null;
  return savePickedImage(sourcePath, project);
}

export function clearProjectChatBackground(project: string): Promise<void> {
  return invoke<void>("remove_project_chat_background", { project });
}

/** Every stored image path the configuration still points at. */
export function referencedChatBackgrounds(): string[] {
  const paths = projectChatBackgroundImagePaths();
  const global = loadChatBackgroundSource();
  if (global.kind === "image") paths.push(global.path);
  paths.push(...profileBackgroundImagePaths());
  return paths;
}

/** Removes stored backgrounds no configuration points at anymore. */
export async function collectOrphanChatBackgrounds(): Promise<number> {
  return invoke<number>("collect_chat_backgrounds", {
    referenced: referencedChatBackgrounds(),
  });
}

export function projectChatBackgroundSrc(
  path: string,
  revision: number,
): string {
  return `${convertFileSrc(path)}?v=${revision}`;
}
