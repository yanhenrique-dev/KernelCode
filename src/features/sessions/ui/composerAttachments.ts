/**
 * Whether the composer may attach files. The host mode can refuse them even
 * when the harness itself accepts attachments: the compact BTW sheet submits
 * text only, so offering tiles there would drop the file at send time.
 */
export function composerAttachmentsSupported(input: {
  allowAttachments?: boolean;
  remote: boolean;
  remoteAttachments: boolean;
  harnessSupports: boolean;
}): boolean {
  if (input.allowAttachments === false) return false;
  if (input.remote && !input.remoteAttachments) return false;
  return input.harnessSupports;
}
