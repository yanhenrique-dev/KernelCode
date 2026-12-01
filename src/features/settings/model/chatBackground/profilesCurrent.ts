import { invoke, readBinaryFile } from "./profilesBridge";
import { loadGlobalChatBackground } from "./legacy";
import { imageExtension } from "./profilesImage";
import { addProfile } from "./profilesStore";
import {
  cloneConfig,
  PROFILE_MAX_IMAGE_BYTES,
  type BackgroundProfile,
} from "./profilesShared";

/** Copies the current image into the content-addressed store first, so a
 * profile keeps its own file when the current background is replaced. */
export async function saveCurrentAsProfile(
  name: string,
): Promise<BackgroundProfile | null> {
  const config = cloneConfig(loadGlobalChatBackground().config);
  if (config.source?.kind === "image") {
    if (!imageExtension(config.source.path)) return null;
    const bytes = await readBinaryFile(config.source.path);
    if (bytes.length === 0 || bytes.length > PROFILE_MAX_IMAGE_BYTES) {
      return null;
    }
    const path = await invoke<string>("save_profile_background_bytes", bytes);
    config.source = { kind: "image", path };
  }
  return addProfile(name, config);
}
