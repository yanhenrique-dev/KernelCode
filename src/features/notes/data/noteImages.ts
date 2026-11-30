import { invoke } from "../../../platform/tauri/invoke";
import {
  attachmentsFromFiles,
  attachmentsFromPaths,
  revokeAttachment,
} from "../../sessions/model/attachments";
import type { Attachment } from "../../sessions/model/session";
import {
  loadLocale,
  t as translate,
  type Translate,
} from "../../../shared/lib/locale";

const trNow: Translate = (key, vars) => translate(loadLocale(), key, vars);

export const NOTE_IMAGE_PREFIX = "/note-assets/";

export type NoteImageAsset = {
  name: string;
  markdownPath: string;
};

export type MarkdownInsertion = {
  value: string;
  cursor: number;
};

export async function saveNoteImagesFromFiles(
  noteId: string,
  files: File[],
): Promise<NoteImageAsset[]> {
  return saveNoteImageAttachments(noteId, await attachmentsFromFiles(files));
}

export async function saveNoteImagesFromPaths(
  noteId: string,
  paths: string[],
): Promise<NoteImageAsset[]> {
  return saveNoteImageAttachments(noteId, await attachmentsFromPaths(paths));
}

async function saveNoteImageAttachments(
  noteId: string,
  attachments: Attachment[],
): Promise<NoteImageAsset[]> {
  const images = attachments.filter((file) => file.kind === "image");
  if (images.length === 0) {
    throw new Error(trNow("notes.image.drop"));
  }

  const saved: NoteImageAsset[] = [];
  let failure: unknown;
  try {
    for (const image of images) {
      let sourcePath = image.path;
      let temporary = false;
      if (!sourcePath && image.data) {
        sourcePath = await invoke<string>("write_attachment", {
          name: image.name,
          data: image.data,
          // A note has no project folder; the copy stays in app data.
          cwd: null,
        });
        temporary = true;
      }
      if (!sourcePath) continue;
      try {
        saved.push(
          await invoke<NoteImageAsset>("notes_save_image", {
            noteId,
            sourcePath,
          }),
        );
      } catch (err: unknown) {
        failure ??= err;
      } finally {
        if (temporary) {
          await invoke("delete_path", { path: sourcePath }).catch(
            () => undefined,
          );
        }
      }
    }
  } finally {
    for (const image of images) revokeAttachment(image);
  }

  if (saved.length === 0) {
    if (failure instanceof Error) throw failure;
    if (failure) throw new Error(String(failure));
    throw new Error(trNow("notes.image.save_failed"));
  }
  return saved;
}

export function noteImageMarkdown(image: NoteImageAsset): string {
  const alt = image.name
    .replace(/[\r\n]+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/[[\]]/g, "\\$&");
  return `![${alt}](${image.markdownPath})`;
}

export function insertNoteImagesMarkdown(
  value: string,
  start: number,
  end: number,
  images: NoteImageAsset[],
): MarkdownInsertion {
  if (images.length === 0) {
    const cursor = Math.max(0, Math.min(start, value.length));
    return { value, cursor };
  }

  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  const before = value.slice(0, from);
  const after = value.slice(to);
  const block = images.map(noteImageMarkdown).join("\n\n");
  const leading = before
    ? before.endsWith("\n\n")
      ? ""
      : before.endsWith("\n")
        ? "\n"
        : "\n\n"
    : "";
  const trailing = after
    ? after.startsWith("\n\n")
      ? ""
      : after.startsWith("\n")
        ? "\n"
        : "\n\n"
    : "";
  const inserted = `${leading}${block}`;

  return {
    value: `${before}${inserted}${trailing}${after}`,
    cursor: before.length + inserted.length,
  };
}

export function isNoteImagePath(value: string): boolean {
  return value.startsWith(NOTE_IMAGE_PREFIX);
}
