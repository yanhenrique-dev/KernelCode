import type { ClipboardEvent } from "react";
import {
  attachmentsFromFiles,
  filesFromClipboard,
  pastedTextFile,
  revokeAttachment,
  uniquePastedFiles,
} from "../model/attachments";
import {
  isFileReferenceText,
  messageFilesFromClipboard,
  nativeClipboardAttachments,
} from "../../../platform/tauri/clipboard";
import {
  captureDraft,
  dropPastedText,
  insertRestoredText,
} from "../../../shared/lib/draftRestore";
import type { Attachment } from "../model/session";

type Options = {
  attachmentsSupported: boolean;
  setPasteError: (value: string | null) => void;
  pasteGenerationRef: { current: number };
  rememberAttachmentRead: (work: Promise<void>) => void;
  addAttachments: (attachments: Attachment[]) => void;
  /** Current chips, so repeated pastes get fresh names. */
  attachmentsRef: { current: Attachment[] };
  /** Project folder: pasted blobs land inside it so the agent can read them. */
  workspaceCwd?: string;
};

/** Paste routing for text, images and files, including native clipboard reads. */
export function createComposerPaste({
  attachmentsSupported,
  setPasteError,
  pasteGenerationRef,
  rememberAttachmentRead,
  addAttachments,
  attachmentsRef,
  workspaceCwd,
}: Options) {
  /** Attach a batch only while the paste that started its read is still current. */
  const attachFiles = (files: File[]) => {
    const generation = pasteGenerationRef.current;
    rememberAttachmentRead(
      attachmentsFromFiles(files, { cwd: workspaceCwd }).then((pasted) => {
        if (pasteGenerationRef.current !== generation) {
          pasted.forEach(revokeAttachment);
          return;
        }
        addAttachments(pasted);
      }),
    );
  };

  return (e: ClipboardEvent<HTMLTextAreaElement>) => {
    setPasteError(null);
    const messageFiles = messageFilesFromClipboard(e.clipboardData);
    if (messageFiles) {
      e.preventDefault();
      const captured = captureDraft(e.currentTarget);
      const text = e.clipboardData.getData("text/plain");
      if (captured) insertRestoredText(captured, text);
      if (!attachmentsSupported) return;
      attachFiles(messageFiles);
      return;
    }
    const files = filesFromClipboard(e.clipboardData);
    if (files.length === 0) {
      // A webview reports a paste as text only, so prose, a screenshot or a
      // file copied in a file manager all arrive here. Prose becomes a text
      // chip; a screenshot/file comes from the native clipboard.
      if (!attachmentsSupported) return;
      const text = e.clipboardData.getData("text/plain");
      if (text && !isFileReferenceText(text)) {
        e.preventDefault();
        attachFiles([pastedTextFile(text, attachmentsRef.current)]);
        return;
      }
      // A file URI becomes a chip, so it is kept out of the draft; with no text
      // at all the paste carried an image the webview cannot see.
      e.preventDefault();
      // Captured before the read crosses an IPC hop. Send and draft reset bump
      // the generation, so a finished read cannot attach onto a draft that is gone.
      const generation = pasteGenerationRef.current;
      const captured = isFileReferenceText(text)
        ? captureDraft(e.currentTarget)
        : null;
      rememberAttachmentRead(
        nativeClipboardAttachments(text)
          .then(({ files: pasted, warning }) => {
            if (pasteGenerationRef.current !== generation) {
              pasted.forEach(revokeAttachment);
              return;
            }
            if (pasted.length) {
              // WebKit can insert the URI after preventDefault. The chip
              // replaces it, so the draft must not keep that text.
              if (captured) dropPastedText(captured, text);
              addAttachments(pasted);
            } else if (captured) insertRestoredText(captured, text);
            if (warning) setPasteError(warning);
          })
          .catch((reason: unknown) => {
            if (pasteGenerationRef.current !== generation) return;
            setPasteError(
              reason instanceof Error ? reason.message : String(reason),
            );
          }),
      );
      return;
    }
    e.preventDefault();
    if (!attachmentsSupported) return;
    attachFiles(uniquePastedFiles(files, attachmentsRef.current));
  };
}
