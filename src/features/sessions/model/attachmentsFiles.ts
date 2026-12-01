import { invoke } from "../../../platform/tauri/invoke";
import { pickFiles as pickFilePaths } from "../../../platform/tauri/fs";
import type { Attachment } from "./session";
import { contentFingerprint, nativePath } from "./attachmentsCollection";
import {
  FOLDER_MIME,
  fallbackName,
  isAttachmentFolder,
  isVisionImage,
  kindFromMime,
  mimeFromFile,
  mimeFromName,
  normalizeImageMime,
  skipName,
} from "./attachmentsMime";

export const MAX_EMBED_BYTES = 20 * 1024 * 1024;

type PathInfo = {
  path: string;
  name: string;
  size: number;
  isDir: boolean;
};

export async function pickAttachments(): Promise<Attachment[]> {
  const paths = await pickFilePaths();
  if (!paths?.length) return [];
  return attachmentsFromPaths(paths);
}

export async function attachmentsFromPaths(
  paths: string[],
): Promise<Attachment[]> {
  const unique = [...new Set(paths.filter((path) => path.trim()))];
  if (unique.length === 0) return [];
  const infos = await invoke<PathInfo[]>("inspect_paths", { paths: unique });
  const out: Attachment[] = [];
  for (const info of infos) {
    const file = await attachmentFromPath(info);
    if (file) out.push(file);
  }
  return out;
}

export async function attachmentsFromFiles(
  files: File[],
  options: { cwd?: string } = {},
): Promise<Attachment[]> {
  const out: Attachment[] = [];
  const pathFiles: string[] = [];
  const blobs: File[] = [];
  for (const file of files) {
    const path = nativePath(file);
    if (path) pathFiles.push(path);
    else blobs.push(file);
  }
  if (pathFiles.length) {
    out.push(...(await attachmentsFromPaths(pathFiles)));
  }
  for (const file of blobs) {
    const item = await attachmentFromBlob(file, options.cwd);
    if (item) out.push(item);
  }
  return out;
}

export async function prepareAttachments(
  files: Attachment[],
): Promise<Attachment[]> {
  return Promise.all(
    files.map(async (file) => {
      if (file.data || !file.path) return file;
      if (!isVisionImage(file.mimeType) || file.size > MAX_EMBED_BYTES) {
        return file;
      }
      try {
        const data = await invoke<string>("read_file_base64", {
          path: file.path,
        });
        return { ...file, data };
      } catch {
        return file;
      }
    }),
  );
}

/** Require a deliverable source instead of silently dropping an attachment. */
export function attachmentPath(file: Attachment): string {
  if (!file.path?.trim()) {
    throw new Error(
      `Cannot attach ${JSON.stringify(file.name)}: no local file path is available. Attach the file again.`,
    );
  }
  return file.path;
}

/** Native harnesses without file blocks can ask their tools to read this path. */
export function attachmentPathText(file: Attachment): string {
  if (isAttachmentFolder(file)) {
    return `Attached folder (list or read the files inside from this path): ${JSON.stringify(attachmentPath(file))}`;
  }
  return `Attached file (read from disk): ${JSON.stringify(attachmentPath(file))}`;
}

async function attachmentFromPath(info: PathInfo): Promise<Attachment | null> {
  if (skipName(info.name)) return null;
  // A folder's name says nothing about its contents, and a harness handed a
  // resource_link for a directory has nothing to open.
  const mimeType = info.isDir ? FOLDER_MIME : mimeFromName(info.name);
  const kind = kindFromMime(mimeType);
  const file: Attachment = {
    id: crypto.randomUUID(),
    name: info.name,
    mimeType,
    kind,
    size: info.size,
    path: info.path,
  };
  if (
    isVisionImage(mimeType) &&
    info.size > 0 &&
    info.size <= MAX_EMBED_BYTES
  ) {
    try {
      file.data = await invoke<string>("read_file_base64", { path: info.path });
      file.contentHash = contentFingerprint(file.data);
    } catch {
      // Fall back to a resource_link so the agent can still read the file.
    }
  }
  return file;
}

async function attachmentFromBlob(
  file: File,
  cwd?: string,
): Promise<Attachment | null> {
  if (skipName(file.name) || file.size < 0) return null;
  const mimeType = mimeFromFile(file);
  const kind = kindFromMime(mimeType);
  const name = file.name.trim() || fallbackName(mimeType);
  const previewUrl = kind === "image" ? URL.createObjectURL(file) : undefined;
  const data = await readBlobBase64(file);
  if (data === null) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    return null;
  }
  let path: string | undefined;
  try {
    path = await invoke<string>("write_attachment", {
      name,
      data,
      cwd: cwd ?? null,
    });
  } catch {
    // A durable copy is required for non-vision files, which travel as a
    // path. Vision images can still fall back to the embedded payload, but
    // that copy is what makes the transcript retain memory until reload.
    if (kind !== "image" || !isVisionImage(mimeType)) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      return null;
    }
  }
  return {
    id: crypto.randomUUID(),
    name,
    mimeType:
      kind === "image" && isVisionImage(mimeType)
        ? normalizeImageMime(mimeType)
        : mimeType,
    kind,
    size: file.size,
    ...(path ? { path } : {}),
    ...(kind === "image" && isVisionImage(mimeType) && data ? { data } : {}),
    previewUrl,
    contentHash: contentFingerprint(data),
  };
}

function readBlobBase64(file: File): Promise<string | null> {
  if (file.size > MAX_EMBED_BYTES) return Promise.resolve(null);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        resolve(null);
        return;
      }
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}
