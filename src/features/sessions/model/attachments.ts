import { convertFileSrc, invoke } from "../../../platform/tauri/invoke";
import {
  basename,
  pickFiles as pickFilePaths,
} from "../../../platform/tauri/fs";
import type { Attachment, AttachmentKind } from "./session";

export const MAX_ATTACHMENTS = 20;
export const MAX_EMBED_BYTES = 20 * 1024 * 1024;

type PathInfo = {
  path: string;
  name: string;
  size: number;
  isDir: boolean;
};

type NativeFile = File & { path?: string };

const SKIP_NAMES = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

/**
 * Stands in for a turn that arrived with files but no words.
 *
 * Sent on the wire only. The transcript keeps the empty text and shows the
 * attachments on their own, so this never reaches the user's own message.
 */
export const ATTACHMENT_ONLY_PROMPT =
  "The user attached these files without saying anything. Use the conversation above to work out what they want done with them, then do that. If the conversation gives you nothing to go on, ask.";

/**
 * The turn's text, or a stand-in when files arrived without any.
 *
 * A turn carrying only attachments never says what to do with them, leaving a
 * model to guess or to ask what the files are for. The conversation so far is
 * the only clue the user left behind, so point the model at it instead.
 */
export function promptText(
  text: string,
  attachments: Attachment[] = [],
): string {
  const trimmed = text.trim();
  if (trimmed || !attachments.length) return trimmed;
  return ATTACHMENT_ONLY_PROMPT;
}

/** A copied folder. No harness can open one, so it travels as its path. */
const FOLDER_MIME = "inode/directory";

/** MIME types providers typically send as vision input. */
const VISION_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
]);

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
  svg: "image/svg+xml",
  tif: "image/tiff",
  tiff: "image/tiff",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mkv: "video/x-matroska",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  html: "text/html",
  htm: "text/html",
  xml: "application/xml",
  json: "application/json",
  yaml: "text/yaml",
  yml: "text/yaml",
  toml: "application/toml",
  rtf: "application/rtf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  gz: "application/gzip",
  tar: "application/x-tar",
  ts: "text/plain",
  tsx: "text/plain",
  js: "text/javascript",
  jsx: "text/plain",
  mjs: "text/javascript",
  cjs: "text/javascript",
  css: "text/css",
  rs: "text/plain",
  py: "text/x-python",
  go: "text/plain",
  java: "text/plain",
  kt: "text/plain",
  swift: "text/plain",
  c: "text/plain",
  h: "text/plain",
  cc: "text/plain",
  cpp: "text/plain",
  hpp: "text/plain",
  cs: "text/plain",
  rb: "text/plain",
  php: "text/plain",
  sh: "text/plain",
  zsh: "text/plain",
  bash: "text/plain",
  sql: "application/sql",
  graphql: "application/graphql",
};

export function persistableAttachment(file: Attachment): Attachment {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    kind: file.kind,
    size: file.size,
    ...(file.path ? { path: file.path } : {}),
  };
}

export function displayAttachments(files: Attachment[]): Attachment[] {
  return files.map((file) => {
    const base = persistableAttachment(file);
    return {
      ...base,
      ...(file.path ? { copyFromPath: true } : {}),
      // The durable path is enough for the transcript. Keeping the composer's
      // blob URL or the base64 copy here kept up to 20 MB per sent screenshot
      // alive for the whole webview lifetime. Legacy attachments without a
      // path still need their embedded payload to render.
      ...(!file.path && file.data ? { data: file.data } : {}),
    };
  });
}

export function attachmentPreviewSrc(file: Attachment): string | undefined {
  if (file.previewUrl) return file.previewUrl;
  if (file.path && file.kind === "image") {
    return convertFileSrc(file.path);
  }
  // The MIME is interpolated into a URL scheme. Only a bare image MIME may
  // form a `data:` image; an untrusted value such as `text/html` must never
  // turn this into a `data:text/html` document.
  if (
    file.data &&
    file.kind === "image" &&
    /^image\/[a-z0-9.+-]+$/i.test(file.mimeType)
  ) {
    return `data:${file.mimeType};base64,${file.data}`;
  }
  return undefined;
}

export function revokeAttachment(file: Attachment) {
  if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
}

export function mergeAttachments(
  existing: Attachment[],
  incoming: Attachment[],
): Attachment[] {
  const next = [...existing];
  for (const file of incoming) {
    // Check before appending: an already-full batch must not grow past the
    // cap by one, and a duplicate must never take a free slot.
    if (next.length >= MAX_ATTACHMENTS) break;
    if (next.some((item) => sameAttachment(item, file))) continue;
    next.push(file);
  }
  return next;
}

/**
 * The already-attached files that the incoming batch duplicates. The composer
 * pulses these tiles red so the user sees which attachment is the repeat,
 * instead of reading an error line in the corner.
 */
export function duplicatedAttachments(
  existing: Attachment[],
  incoming: Attachment[],
): Attachment[] {
  const seen = [...existing];
  const flagged: Attachment[] = [];
  for (const file of incoming) {
    const match = seen.find((item) => sameAttachment(item, file));
    if (match) {
      if (!flagged.includes(match)) flagged.push(match);
      continue;
    }
    seen.push(file);
  }
  return flagged;
}

/**
 * Two attachments are the same file when they share an id, a path, or their
 * bytes. The bytes matter for pasted images: the clipboard hands out a new
 * file with a new id every time, so only the content catches the second copy.
 */
function sameAttachment(item: Attachment, file: Attachment): boolean {
  if (item.id === file.id) return true;
  if (item.path && file.path && item.path === file.path) return true;
  if (
    item.contentHash &&
    file.contentHash &&
    item.contentHash === file.contentHash
  ) {
    return true;
  }
  return false;
}

/**
 * Fingerprint of a payload, so the same bytes always answer the same.
 *
 * Two independent FNV-1a lanes over the base64 text: 64 bits of fingerprint
 * without a crypto dependency, since a webview is not always a secure
 * context and `crypto.subtle` can be missing there.
 */
export function contentFingerprint(data: string): string {
  let low = 0x811c9dc5;
  let high = 0x9e3779b9;
  for (let index = 0; index < data.length; index++) {
    const code = data.charCodeAt(index);
    low = Math.imul(low ^ code, 0x01000193);
    high = Math.imul(high ^ code, 0x85ebca6b);
  }
  return `${(low >>> 0).toString(16).padStart(8, "0")}${(high >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

type ClipboardFileItem = {
  kind: string;
  type: string;
  getAsFile: () => File | null;
};

/** Clipboard files plus items. WebKit's FileList is often truncated to the first file. */
export function filesFromClipboard(
  data:
    | {
        files?: ArrayLike<File> | null;
        items?: ArrayLike<ClipboardFileItem> | null;
      }
    | null
    | undefined,
): File[] {
  const fromList = arrayLike(data?.files);
  const fromItems: File[] = [];
  for (const item of arrayLike(data?.items)) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file) fromItems.push(file);
  }
  return fromItems.length > fromList.length ? fromItems : fromList;
}

function arrayLike<T>(list: ArrayLike<T> | null | undefined): T[] {
  return list ? Array.from(list) : [];
}

/** Pasted prose travels as a real text attachment, not loose composer text. */
export function pastedTextFile(
  text: string,
  existing: readonly Attachment[],
): File {
  return new File(
    [text],
    nextPastedName("pasted-text", "txt", attachmentNames(existing)),
    { type: "text/plain" },
  );
}

/** Clipboard blobs arrive as "image"/"blob"; number them so chips never collide. */
export function uniquePastedFiles(
  files: File[],
  existing: readonly Attachment[],
): File[] {
  const used = attachmentNames(existing);
  return files.map((file) => {
    const base = file.name.trim().toLowerCase();
    const generic =
      !base ||
      base === "image" ||
      base === "image.png" ||
      base === "blob" ||
      base === "blob.png";
    if (!generic) {
      used.add(base);
      return file;
    }
    const ext =
      extension(file.name) || (file.type === "image/jpeg" ? "jpg" : "png");
    const name = nextPastedName("image", ext, used);
    used.add(name.toLowerCase());
    const clone = new File([file], name, {
      type: file.type || mimeFromName(name),
      lastModified: file.lastModified,
    });
    const path = (file as NativeFile).path;
    if (path) (clone as NativeFile).path = path;
    return clone;
  });
}

function attachmentNames(files: readonly Attachment[]): Set<string> {
  return new Set(files.map((file) => file.name.trim().toLowerCase()));
}

function nextPastedName(
  base: string,
  ext: string,
  used: Set<string>,
): string {
  for (let index = 1; ; index += 1) {
    const name = index === 1 ? `${base}.${ext}` : `${base}-${index}.${ext}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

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

export function isAttachmentFolder(file: Attachment): boolean {
  return file.mimeType === FOLDER_MIME;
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
    path = await invoke<string>("write_attachment", { name, data, cwd: cwd ?? null });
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

function mimeFromFile(file: File): string {
  const fromName = mimeFromName(file.name);
  if (file.type && file.type !== "application/octet-stream") {
    if (fromName !== "application/octet-stream") return fromName;
    return file.type;
  }
  return fromName;
}

function mimeFromName(name: string): string {
  const ext = extension(name);
  if (!ext) return "application/octet-stream";
  return (
    MIME_BY_EXT[ext] ??
    (isTextExt(ext) ? "text/plain" : "application/octet-stream")
  );
}

function isTextExt(ext: string): boolean {
  return [
    "txt",
    "md",
    "rst",
    "log",
    "cfg",
    "ini",
    "env",
    "lock",
    "gradle",
    "cmake",
    "mk",
    "vue",
    "svelte",
    "astro",
    "scss",
    "sass",
    "less",
    "lua",
    "r",
    "jl",
    "ex",
    "exs",
    "erl",
    "hs",
    "ml",
    "clj",
    "scala",
    "groovy",
    "dart",
    "nim",
    "zig",
    "proto",
    "graphqls",
  ].includes(ext);
}

function kindFromMime(mimeType: string): AttachmentKind {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  return "file";
}

export function isVisionImage(mimeType: string): boolean {
  return VISION_MIME.has(mimeType.toLowerCase());
}

export function normalizeImageMime(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  if (mime === "image/jpg") return "image/jpeg";
  return mime;
}

function extension(name: string): string {
  const base = basename(name).toLowerCase();
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1);
}

function skipName(name: string): boolean {
  return SKIP_NAMES.has(basename(name).toLowerCase());
}

function nativePath(file: File): string | undefined {
  const path = (file as NativeFile).path;
  return path?.trim() ? path : undefined;
}

function fallbackName(mimeType: string): string {
  if (mimeType === "image/png") return "image.png";
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") return "image.jpg";
  if (mimeType === "image/gif") return "image.gif";
  if (mimeType === "image/webp") return "image.webp";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  return "attachment";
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
