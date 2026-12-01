/**
 * Public entry point for the attachment model.
 *
 * The behavior lives in three focused modules: MIME detection and validation,
 * pure collection/paste helpers, and path/blob persistence. This module only
 * keeps the historical import surface stable.
 */
export {
  ATTACHMENT_ONLY_PROMPT,
  MAX_ATTACHMENTS,
  attachmentPreviewSrc,
  contentFingerprint,
  displayAttachments,
  duplicatedAttachments,
  filesFromClipboard,
  mergeAttachments,
  pastedTextFile,
  persistableAttachment,
  promptText,
  revokeAttachment,
  uniquePastedFiles,
} from "./attachmentsCollection";

export {
  MAX_EMBED_BYTES,
  attachmentPath,
  attachmentPathText,
  attachmentsFromFiles,
  attachmentsFromPaths,
  pickAttachments,
  prepareAttachments,
} from "./attachmentsFiles";

export {
  isAttachmentFolder,
  isVisionImage,
  normalizeImageMime,
} from "./attachmentsMime";
