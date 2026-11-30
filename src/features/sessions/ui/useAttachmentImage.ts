import { useCallback, useEffect, useRef, useState } from "react";
import { readBinaryFile } from "../data/attachmentBytes";
import type { Attachment } from "../model/session";

/**
 * Attachment previews can point at a file that was moved or deleted. Try the
 * original src, then read the saved bytes from disk; only show a broken image
 * icon when both fail. Blob URLs are revoked on change and unmount.
 */
export function useAttachmentImage(
  attachment: Attachment,
  preview: string | null | undefined,
) {
  const initial = preview ?? null;
  const [src, setSrc] = useState<string | null>(initial);
  const [failed, setFailed] = useState(false);
  const objectUrl = useRef<string | null>(null);
  const retrying = useRef(false);

  useEffect(() => {
    setSrc(initial);
    setFailed(false);
    return () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
      retrying.current = false;
    };
  }, [initial]);

  const onError = useCallback(() => {
    // The blob is the one retry. A corrupt file that fails to decode again
    // must stop here instead of re-reading the same bytes in a loop.
    if (
      retrying.current ||
      objectUrl.current != null ||
      !attachment.path ||
      typeof URL.createObjectURL !== "function"
    ) {
      setFailed(true);
      return;
    }
    retrying.current = true;
    void readBinaryFile(attachment.path)
      .then((bytes) => {
        const blob = new Blob([bytes], { type: attachment.mimeType });
        const url = URL.createObjectURL(blob);
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = url;
        setSrc(url);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [attachment.mimeType, attachment.path]);

  return { src, failed, onError };
}
