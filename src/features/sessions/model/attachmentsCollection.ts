import { convertFileSrc } from "../../../platform/tauri/invoke";
import type { Attachment } from "./session";
import { extension, mimeFromName } from "./attachmentsMime";

export const MAX_ATTACHMENTS = 20;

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

type NativeFile = File & { path?: string };

/** Absolute path Tauri put on a native File, when it is a real one. */
export function nativePath(file: File): string | undefined {
  const path = (file as NativeFile).path;
  return path?.trim() ? path : undefined;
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
