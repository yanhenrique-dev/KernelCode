import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type RefObject,
} from "react";
import type { Translate } from "../../../shared/lib/locale";
import {
  attachmentsFromFiles,
  filesFromClipboard,
  mergeAttachments,
  pastedTextFile,
  pickAttachments,
  revokeAttachment,
  uniquePastedFiles,
} from "../../sessions/model/attachments";
import type { Attachment } from "../../sessions/model/session";
import { useFileDrop } from "../../sessions/hooks/useFileDrop";

const DROP_STATE = { current: { attachmentsSupported: true, remote: false } };

type Params = {
  t: Translate;
  enabled: boolean;
  submitting: boolean;
  submittingRef: RefObject<boolean>;
};

/**
 * Owns the pending attachments, the asynchronous reads that feed them and the
 * drop targets. Reads and the send promise share a generation counter so a
 * file that resolves after unmount, or after the message was sent, is revoked
 * instead of leaking into the next draft.
 */
export function useMonoComposerAttachments({
  t,
  enabled,
  submitting,
  submittingRef,
}: Params) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const attachmentsRef = useRef(attachments);
  const readGeneration = useRef(0);
  const pendingReadsRef = useRef(0);
  const [pendingReads, setPendingReads] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [dropError, setDropError] = useState<string | null>(null);

  useLayoutEffect(
    () => () => {
      readGeneration.current++;
      for (const file of attachmentsRef.current) revokeAttachment(file);
    },
    [],
  );

  const add = (incoming: Attachment[]) => {
    if (incoming.length === 0) return;
    const next = mergeAttachments(attachmentsRef.current, incoming);
    attachmentsRef.current = next;
    setAttachments(next);
  };
  const readAttachments = useCallback(
    (read: () => Promise<Attachment[]>, dropped = false) => {
      if (submittingRef.current) return;
      const generation = readGeneration.current;
      pendingReadsRef.current++;
      setPendingReads(pendingReadsRef.current);
      setDropError(null);
      Promise.resolve()
        .then(read)
        .then((incoming) => {
          if (generation !== readGeneration.current) {
            incoming.forEach(revokeAttachment);
            return;
          }
          if (incoming.length === 0) {
            if (dropped) setDropError(t("composer.drop_empty"));
            return;
          }
          add(incoming);
        })
        .catch((reason: unknown) => {
          if (generation === readGeneration.current)
            setDropError(
              reason instanceof Error ? reason.message : String(reason),
            );
        })
        .finally(() => {
          pendingReadsRef.current--;
          if (generation === readGeneration.current)
            setPendingReads(pendingReadsRef.current);
        });
    },
    [t, submittingRef],
  );
  const readDropped = useCallback(
    (read: () => Promise<Attachment[]>) => {
      readAttachments(read, true);
    },
    [readAttachments],
  );
  const fileDrag = useFileDrop({
    anchor: box,
    enabled: enabled && !submitting,
    state: DROP_STATE,
    read: readDropped,
    onError: setDropError,
  });

  const pick = () => readAttachments(pickAttachments);
  const remove = (file: Attachment) => {
    if (submittingRef.current) return;
    revokeAttachment(file);
    const next = attachmentsRef.current.filter((item) => item.id !== file.id);
    attachmentsRef.current = next;
    setAttachments(next);
  };
  const clear = () => {
    attachmentsRef.current = [];
    setAttachments([]);
  };
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = uniquePastedFiles(
      filesFromClipboard(event.clipboardData),
      attachmentsRef.current,
    );
    if (files.length > 0) {
      event.preventDefault();
      readAttachments(() => attachmentsFromFiles(files));
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    readAttachments(() =>
      attachmentsFromFiles([pastedTextFile(text, attachmentsRef.current)]),
    );
  };

  return {
    attachments,
    attachmentsRef,
    pendingReads,
    pendingReadsRef,
    readGeneration,
    dropError,
    setDropError,
    fileDrag,
    box,
    pick,
    remove,
    clear,
    onPaste,
  };
}
